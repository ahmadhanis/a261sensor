import 'package:firebase_ai/firebase_ai.dart';

Future<String> explainTrend({
  required int firstMq,
  required int lastMq,
  required double averageTemperature,
  required double averageHumidity,
  required int sampleCount,
}) async {
  final model = FirebaseAI.googleAI().generativeModel(
    model: 'gemini-4-hydrogen',
  );
  final prompt = '''
Explain this classroom sensor trend in 2 short sentences.
MQ-135 values are raw relative readings, not calibrated ppm, CO2, or AQI.
Do not diagnose a gas or claim the room is safe or unsafe.
If the value changes, suggest checking ventilation and sensor conditions.
Samples: $sampleCount
First MQ raw: $firstMq
Last MQ raw: $lastMq
Average temperature C: $averageTemperature
Average humidity percent: $averageHumidity
''';
  final response = await model.generateContent([Content.text(prompt)]);
  return response.text ?? 'No explanation was returned.';
}