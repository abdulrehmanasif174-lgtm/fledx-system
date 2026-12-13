import 'dart:async';
import 'package:flutter/material.dart';
import 'package:shared_preferences/shared_preferences.dart';
import '../models/fledx_models.dart';
import '../services/api_service.dart';
import '../utils/constants.dart';

class AppProvider extends ChangeNotifier {
  static const String _langKey = 'fledx_rider_lang';
  final FledxApiService api = FledxApiService();

  bool isLoading = false;
  RiderModel? currentRider;
  AssignedBikeModel? assignedBike;
  int unreadNotifications = 0;
  int unreadChatCount = 0;
  String langCode = 'en';
  Timer? _pollTimer;

  Locale get locale => Locale(langCode);
  bool get isRtl => langCode == 'ar';

  Future<void> loadSavedLanguage() async {
    final prefs = await SharedPreferences.getInstance();
    final saved = prefs.getString(_langKey);
    if (saved == 'en' || saved == 'ar') {
      langCode = saved!;
      notifyListeners();
    }
  }

  Future<void> setLanguage(String code) async {
    langCode = (code == 'ar') ? 'ar' : 'en';
    notifyListeners();
    final prefs = await SharedPreferences.getInstance();
    await prefs.setString(_langKey, langCode);
  }

  Future<bool> restoreSession() async {
    await loadSavedLanguage();
    final token = await api.getToken();
    if (token == null || token.isEmpty) return false;
    final res = await api.call('validateSession');
    if (res.success && res.data is Map<String, dynamic>) {
      currentRider = RiderModel.fromJson(res.data['rider']);
      await refreshDashboard();
      startPolling();
      return true;
    }
    await api.clearToken();
    return false;
  }

  Future<ApiResponse> login(String riderId, String pin) async {
    isLoading = true;
    notifyListeners();
    final res = await api.call('loginRider', {'RiderID': riderId, 'PIN': pin});
    if (res.success && res.data is Map<String, dynamic>) {
      await api.saveToken(res.data['token']);
      currentRider = RiderModel.fromJson(res.data['rider']);
      await refreshDashboard();
      startPolling();
    }
    isLoading = false;
    notifyListeners();
    return res;
  }

  Future<void> refreshDashboard() async {
    final res = await api.call('getRiderDashboard');
    if (res.success && res.data is Map<String, dynamic>) {
      currentRider = RiderModel.fromJson(res.data['rider']);
      assignedBike = res.data['assignedBike'] != null
          ? AssignedBikeModel.fromJson(res.data['assignedBike'])
          : null;
      unreadNotifications = int.tryParse('${res.data['unreadNotifications'] ?? 0}') ?? 0;
      unreadChatCount = int.tryParse('${res.data['unreadChatCount'] ?? 0}') ?? 0;
      notifyListeners();
    }
  }

  void startPolling() {
    _pollTimer?.cancel();
    _pollTimer = Timer.periodic(FledxConfig.pollInterval, (_) => refreshDashboard());
  }

  Future<void> logout() async {
    _pollTimer?.cancel();
    await api.call('logoutRider');
    await api.clearToken();
    currentRider = null;
    assignedBike = null;
    notifyListeners();
  }
}
