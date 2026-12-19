import 'package:firebase_database/firebase_database.dart';
import 'package:flutter/material.dart';

class RoomSenseAlertInbox extends StatefulWidget {
  const RoomSenseAlertInbox({super.key, required this.uid});
  final String uid;

  @override
  State<RoomSenseAlertInbox> createState() => _RoomSenseAlertInboxState();
}

class _RoomSenseAlertInboxState extends State<RoomSenseAlertInbox> {
  late final Stream<DatabaseEvent> alerts;
  late final Stream<DatabaseEvent> reads;

  @override
  void initState() {
    super.initState();
    final db = FirebaseDatabase.instance;
    alerts = db.ref('devices/roomsense-01/alerts')
        .orderByChild('created_at').limitToLast(20).onValue;
    reads = db.ref('users/${widget.uid}/alertReads').onValue;
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(title: const Text('RoomSense alerts')),
      body: StreamBuilder<DatabaseEvent>(
        stream: alerts,
        builder: (context, alertSnapshot) {
          if (alertSnapshot.hasError) {
            return const Center(child: Text('Could not load alerts'));
          }
          if (!alertSnapshot.hasData) {
            return const Center(child: CircularProgressIndicator());
          }
          final items = alertSnapshot.data!.snapshot.children.toList();

          return StreamBuilder<DatabaseEvent>(
            stream: reads,
            builder: (context, readSnapshot) {
              if (readSnapshot.hasError) {
                return const Center(child: Text('Could not load read status'));
              }
              if (!readSnapshot.hasData) {
                return const Center(child: CircularProgressIndicator());
              }
              final rawReads = readSnapshot.data!.snapshot.value;
              final readMap = rawReads is Map
                  ? Map<Object?, Object?>.from(rawReads)
                  : <Object?, Object?>{};
              final unread = items.where((item) =>
                  readMap[item.key] != true).length;

              if (items.isEmpty) {
                return const Center(child: Text('No alerts yet'));
              }
              return Column(children: [
                Padding(
                  padding: const EdgeInsets.all(12),
                  child: Text('Unread: $unread'),
                ),
                Expanded(
                  child: ListView(children: items.reversed.map<Widget>((item) {
                    final id = item.key;
                    final value = item.value;
                    if (id == null || value is! Map) {
                      return const SizedBox.shrink();
                    }
                    final data = Map<Object?, Object?>.from(value);
                    final status = data['status']?.toString() ?? 'Alert';
                    final raw = data['mq_raw']?.toString() ?? '—';
                    final source = data['mq_source']?.toString() ?? 'HARDWARE';
                    final stamp = data['created_at'];
                    final time = stamp is num
                        ? DateTime.fromMillisecondsSinceEpoch(stamp.toInt())
                            .toLocal().toString()
                        : 'Time unavailable';
                    final isUnread = readMap[id] != true;
                    return ListTile(
                      title: Text(status),
                      subtitle: Text('MQ $source: $raw · $time'),
                      trailing: Icon(isUnread
                          ? Icons.mark_email_unread
                          : Icons.drafts_outlined),
                      onTap: () async {
                        await FirebaseDatabase.instance
                            .ref('users/${widget.uid}/alertReads/$id')
                            .set(true);
                      },
                    );
                  }).toList()),
                ),
              ]);
            },
          );
        },
      ),
    );
  }
}