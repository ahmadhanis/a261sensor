import 'package:firebase_auth/firebase_auth.dart';

final auth = FirebaseAuth.instance;

Future<UserCredential> createAccount(String email, String password) {
  return auth.createUserWithEmailAndPassword(
    email: email.trim(),
    password: password,
  );
}

Future<UserCredential> signIn(String email, String password) {
  return auth.signInWithEmailAndPassword(
    email: email.trim(),
    password: password,
  );
}

Future<void> sendResetEmail(String email) {
  return auth.sendPasswordResetEmail(email: email.trim());
}

Future<void> signOut() => auth.signOut();