import 'dart:convert';
import 'package:http/http.dart' as http;
import 'package:shared_preferences/shared_preferences.dart';
import '../utils/constants.dart';

class ApiResponse {
  final bool success;
  final String message;
  final dynamic data;

  ApiResponse({required this.success, required this.message, this.data});

  factory ApiResponse.fromJson(Map<String, dynamic> json) {
    return ApiResponse(
      success: json['success'] == true,
      message: (json['message'] ?? '').toString(),
      data: json['data'],
    );
  }
}

class FledxApiService {
  static const String _tokenKey = 'fledx_rider_token';
  static String? _cachedToken;

  Future<String?> getToken() async {
    if (_cachedToken != null) return _cachedToken;
    final prefs = await SharedPreferences.getInstance();
    _cachedToken = prefs.getString(_tokenKey);
    return _cachedToken;
  }

  Future<void> saveToken(String token) async {
    _cachedToken = token;
    final prefs = await SharedPreferences.getInstance();
    await prefs.setString(_tokenKey, token);
  }

  Future<void> clearToken() async {
    _cachedToken = null;
    final prefs = await SharedPreferences.getInstance();
    await prefs.remove(_tokenKey);
  }

  Future<ApiResponse> call(String action, [Map<String, dynamic>? payload]) async {
    final token = await getToken();
    final body = <String, dynamic>{
      'action': action,
      if (token != null && token.isNotEmpty) 'token': token,
      if (payload != null) ...payload,
    };

    try {
      final res = await http.post(
        Uri.parse(FledxConfig.apiUrl),
        headers: {'Content-Type': 'application/json'},
        body: jsonEncode(body),
      );

      if (res.statusCode >= 200 && res.statusCode < 400) {
        final decoded = jsonDecode(res.body) as Map<String, dynamic>;
        return ApiResponse.fromJson(decoded);
      }
      return ApiResponse(success: false, message: 'Server returned HTTP ${res.statusCode}');
    } catch (e) {
      return ApiResponse(success: false, message: 'Network error: $e');
    }
  }
}
