import 'package:firebase_auth/firebase_auth.dart';
import 'package:firebase_database/firebase_database.dart';
import 'package:flutter/material.dart';
import '../services/auth_service.dart';
import 'alert_inbox_page.dart';

class MonitorPage extends StatefulWidget {
  const MonitorPage({super.key});

  @override
  State<MonitorPage> createState() => _MonitorPageState();
}

class _MonitorPageState extends State<MonitorPage> {
  late final Stream<DatabaseEvent> _latest;
  late final Stream<DatabaseEvent> _history;

  @override
  void initState() {
    super.initState();
    final device = FirebaseDatabase.instance.ref('devices/roomsense-01');
    _latest = device.child('latest').onValue;
    _history = device
        .child('history')
        .orderByChild('updated_at')
        .limitToLast(20)
        .onValue;
  }

  String _show(Object? value) => value?.toString() ?? '—';

  String _time(Object? value) {
    if (value is! num) return 'Time unavailable';
    return DateTime.fromMillisecondsSinceEpoch(
      value.toInt(),
    ).toLocal().toString();
  }

  Future<void> _leaveAccount() async {
    try {
      await signOut();
    } catch (_) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          const SnackBar(content: Text('Could not sign out. Try again.')),
        );
      }
    }
  }

  @override
  Widget build(BuildContext context) {
    final email = FirebaseAuth.instance.currentUser?.email ?? 'Student';
    return Scaffold(
      appBar: AppBar(
        title: const Text('RoomSense'),
        actions: [
          IconButton(
            tooltip: 'Alerts',
            icon: const Icon(Icons.notifications),
            onPressed: () {
              final uid = FirebaseAuth.instance.currentUser?.uid;
              if (uid == null) return;
              Navigator.of(context).push(
                MaterialPageRoute(
                  builder: (context) => RoomSenseAlertInbox(uid: uid),
                ),
              );
            },
          ),
          IconButton(
            tooltip: 'Sign out',
            onPressed: _leaveAccount,
            icon: const Icon(Icons.logout),
          ),
        ],
      ),
      body: ListView(
        padding: const EdgeInsets.all(16),
        children: [
          Text('Signed in as $email'),
          const SizedBox(height: 16),
          Card(
            child: Padding(
              padding: const EdgeInsets.all(16),
              child: StreamBuilder<DatabaseEvent>(
                stream: _latest,
                builder: (context, snapshot) {
                  if (snapshot.hasError) {
                    return const Text(
                      'Could not read data. Check sign-in and database rules.',
                    );
                  }
                  if (snapshot.connectionState == ConnectionState.waiting) {
                    return const Center(child: CircularProgressIndicator());
                  }
                  final value = snapshot.data?.snapshot.value;
                  if (value is! Map) {
                    return const Text('Waiting for the first ESP32 reading.');
                  }
                  final data = Map<Object?, Object?>.from(value);
                  final status = _show(data['status']);
                  return Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(
                        'Current status: $status',
                        style: Theme.of(context).textTheme.titleLarge,
                      ),
                      const Divider(),
                      Text(
                        'MQ source: ${_show(data['mq_source'] ?? 'HARDWARE')}',
                      ),
                      Text('MQ raw reading: ${_show(data['mq_raw'])}'),
                      Text('Temperature: ${_show(data['temperature_c'])} °C'),
                      Text('Humidity: ${_show(data['humidity_pct'])} %RH'),
                      Text('Last update: ${_time(data['updated_at'])}'),
                      const SizedBox(height: 8),
                      const Text(
                        'MQ raw values show a relative sensor trend; they are not gas concentration or AQI.',
                      ),
                    ],
                  );
                },
              ),
            ),
          ),
          const SizedBox(height: 8),
          Text(
            'Recent readings',
            style: Theme.of(context).textTheme.titleLarge,
          ),
          StreamBuilder<DatabaseEvent>(
            stream: _history,
            builder: (context, snapshot) {
              if (snapshot.hasError) {
                return const ListTile(
                  title: Text('Could not load reading history.'),
                );
              }
              if (snapshot.connectionState == ConnectionState.waiting) {
                return const Padding(
                  padding: EdgeInsets.all(16),
                  child: Center(child: CircularProgressIndicator()),
                );
              }
              final List<DataSnapshot> rows =
                  snapshot.data?.snapshot.children.toList() ?? <DataSnapshot>[];
              if (rows.isEmpty) {
                return const ListTile(title: Text('No history yet.'));
              }
              return Column(
                children: rows.reversed.map((row) {
                  final value = row.value;
                  if (value is! Map) return const SizedBox.shrink();
                  final data = Map<Object?, Object?>.from(value);
                  return ListTile(
                    title: Text('MQ raw: ${_show(data['mq_raw'])}'),
                    subtitle: Text(
                      '${_show(data['mq_source'] ?? 'HARDWARE')} · ${_time(data['updated_at'])}',
                    ),
                    trailing: Text('${_show(data['temperature_c'])} °C'),
                  );
                }).toList(),
              );
            },
          ),
        ],
      ),
    );
  }
}
