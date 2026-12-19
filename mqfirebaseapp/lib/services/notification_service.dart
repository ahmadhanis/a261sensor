import 'package:firebase_auth/firebase_auth.dart';
import 'package:firebase_database/firebase_database.dart';
import 'package:firebase_messaging/firebase_messaging.dart';

Future<void> enableRoomSensePush(String uid) async {
  final messaging = FirebaseMessaging.instance;
  final permission = await messaging.requestPermission();
  final allowed = permission.authorizationStatus == AuthorizationStatus.authorized ||
      permission.authorizationStatus == AuthorizationStatus.provisional;
  if (!allowed) return; // in-app inbox still works

  final db = FirebaseDatabase.instance;
  final token = await messaging.getToken();
  if (token != null) {
    await db.ref('users/$uid/fcmToken').set(token);
    await db.ref('devices/roomsense-01/subscribers/$uid').set(true);
  }
}

// Call once after Firebase is ready and this user has signed in.
void registerRoomSenseFcmHandlers(
    Future<void> Function(String? alertId) openAlert) {
  final db = FirebaseDatabase.instance;
  FirebaseMessaging.instance.onTokenRefresh.listen((token) async {
    final uid = FirebaseAuth.instance.currentUser?.uid;
    if (uid == null) return;
    final optedIn = await db
        .ref('devices/roomsense-01/subscribers/$uid')
        .get();
    if (optedIn.value == true) {
      await db.ref('users/$uid/fcmToken').set(token);
    }
  });

  FirebaseMessaging.onMessage.listen((message) {
    // Refresh the live inbox or show an in-app banner.
  });
  FirebaseMessaging.onMessageOpenedApp.listen((message) {
    openAlert(message.data['alertId']);
  });
}

Future<String?> initialRoomSenseAlertId() async {
  final message = await FirebaseMessaging.instance.getInitialMessage();
  return message?.data['alertId'] as String?;
}