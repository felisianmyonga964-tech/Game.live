import 'dart:convert';
import 'package:http/http.dart' as http;
import 'package:image_picker/image_picker.dart';

const String kDefaultServerOrigin =
    'https://ais-pre-ntl6jascdfg74fusqifxuo-344862703937.europe-west2.run.app';

const List<String> kGames = [
  'eFootball',
  'EA SPORTS FC',
  'FC Mobile',
  'FIFA Mods',
  'Other',
];

class LegaApiService {
  static String normalizeOrigin(String origin) {
    final trimmed = origin.trim().replaceAll(RegExp(r'/+$'), '');
    return trimmed.isEmpty ? kDefaultServerOrigin : trimmed;
  }

  static String resolveMediaUrl(String origin, String url) {
    if (url.isEmpty) return '';
    if (url.startsWith('http://') || url.startsWith('https://')) return url;
    return '${normalizeOrigin(origin)}$url';
  }

  static Future<List<Map<String, dynamic>>> fetchIceServers(String origin) async {
    final defaultIce = <Map<String, dynamic>>[
      {
        'urls': ['stun:stun.l.google.com:19302', 'stun:stun1.l.google.com:19302'],
      },
    ];
    try {
      final res = await http
          .get(Uri.parse('${normalizeOrigin(origin)}/api/ice-servers'))
          .timeout(const Duration(seconds: 8));
      if (res.statusCode == 200) {
        final decoded = jsonDecode(res.body) as Map<String, dynamic>;
        final list = decoded['iceServers'];
        if (list is List && list.isNotEmpty) {
          return list
              .whereType<Map>()
              .map((e) => Map<String, dynamic>.from(e))
              .toList();
        }
      }
    } catch (_) {
      // Keep default public STUN servers
    }
    return defaultIce;
  }

  static Future<List<Map<String, dynamic>>> fetchActiveRooms(String origin) async {
    try {
      final res = await http
          .get(Uri.parse('${normalizeOrigin(origin)}/api/live/rooms'))
          .timeout(const Duration(seconds: 8));
      if (res.statusCode == 200) {
        final decoded = jsonDecode(res.body) as Map<String, dynamic>;
        final list = decoded['rooms'];
        if (list is List) {
          return list
              .whereType<Map>()
              .map((e) => Map<String, dynamic>.from(e))
              .toList();
        }
      }
    } catch (_) {
      // Return empty list if offline
    }
    return [];
  }

  static String _inferMimeType(String filename) {
    final lower = filename.toLowerCase();
    if (lower.endsWith('.png')) return 'image/png';
    if (lower.endsWith('.webp')) return 'image/webp';
    if (lower.endsWith('.gif')) return 'image/gif';
    return 'image/jpeg';
  }

  static Future<String> uploadPickedImage(String origin, XFile file) async {
    final bytes = await file.readAsBytes();
    final mimeType = file.mimeType != null && file.mimeType!.startsWith('image/')
        ? file.mimeType!
        : _inferMimeType(file.name);
    final payload = {
      'mimeType': mimeType,
      'dataBase64': base64Encode(bytes),
    };
    final res = await http
        .post(
          Uri.parse('${normalizeOrigin(origin)}/api/uploads'),
          headers: {'Content-Type': 'application/json'},
          body: jsonEncode(payload),
        )
        .timeout(const Duration(seconds: 25));
    final body = jsonDecode(res.body) as Map<String, dynamic>;
    if (res.statusCode >= 200 && res.statusCode < 300 && body['url'] is String) {
      return body['url'] as String;
    }
    throw Exception(body['error']?.toString() ?? 'Imeshindikana kupakia picha.');
  }

  static Future<Map<String, dynamic>> checkAdminStatus(String origin) async {
    final res = await http
        .get(Uri.parse('${normalizeOrigin(origin)}/api/admin/status'))
        .timeout(const Duration(seconds: 8));
    if (res.statusCode == 200) {
      return jsonDecode(res.body) as Map<String, dynamic>;
    }
    throw Exception('Server haikujibu.');
  }

  static Future<String> verifyOrSetupAdmin(
    String origin, {
    required String passcode,
    required bool configured,
  }) async {
    final clean = passcode.trim();
    if (clean.length < 4) {
      throw Exception('Passcode lazima iwe na herufi au tarakimu 4 au zaidi.');
    }
    Future<http.Response> send(String endpoint) {
      return http
          .post(
            Uri.parse('${normalizeOrigin(origin)}$endpoint'),
            headers: {'Content-Type': 'application/json'},
            body: jsonEncode({'passcode': clean}),
          )
          .timeout(const Duration(seconds: 12));
    }

    var res = await send(configured ? '/api/admin/verify' : '/api/admin/setup');
    var body = jsonDecode(res.body) as Map<String, dynamic>;
    final errText = body['error']?.toString() ?? '';

    if (res.statusCode == 409 && configured && errText.toLowerCase().contains('no admin passcode')) {
      res = await send('/api/admin/setup');
      body = jsonDecode(res.body) as Map<String, dynamic>;
    }

    if (res.statusCode >= 200 && res.statusCode < 300 && body['token'] is String) {
      return body['token'] as String;
    }
    if (res.statusCode == 401) {
      throw Exception('Passcode si sahihi. Jaribu tena.');
    }
    if (res.statusCode == 429) {
      throw Exception('Umejaribu mara nyingi. Subiri dakika chache kisha jaribu tena.');
    }
    throw Exception(body['error']?.toString() ?? 'Imeshindikana kuthibitisha passcode.');
  }

  static Future<String> editTextWithAi(
    String origin, {
    required String text,
    required String action,
    required String targetLanguage,
    required String tone,
  }) async {
    final res = await http
        .post(
          Uri.parse('${normalizeOrigin(origin)}/api/ai/edit'),
          headers: {'Content-Type': 'application/json'},
          body: jsonEncode({
            'text': text,
            'action': action,
            'targetLanguage': targetLanguage,
            'tone': tone,
          }),
        )
        .timeout(const Duration(seconds: 30));
    final body = jsonDecode(res.body) as Map<String, dynamic>;
    if (res.statusCode >= 200 && res.statusCode < 300 && body['result'] is String) {
      return body['result'] as String;
    }
    throw Exception(body['error']?.toString() ?? 'Imeshindikana kuhariri maandishi.');
  }

  static Future<String> chatWithAi(
    String origin, {
    required List<Map<String, String>> messages,
    required String language,
  }) async {
    final res = await http
        .post(
          Uri.parse('${normalizeOrigin(origin)}/api/ai/chat'),
          headers: {'Content-Type': 'application/json'},
          body: jsonEncode({
            'messages': messages,
            'language': language,
          }),
        )
        .timeout(const Duration(seconds: 30));
    final body = jsonDecode(res.body) as Map<String, dynamic>;
    if (res.statusCode >= 200 && res.statusCode < 300 && body['reply'] is String) {
      return body['reply'] as String;
    }
    throw Exception(body['error']?.toString() ?? 'Imeshindikana kupata jibu la AI.');
  }
}

