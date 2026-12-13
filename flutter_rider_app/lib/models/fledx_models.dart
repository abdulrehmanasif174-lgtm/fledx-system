class RiderModel {
  final String riderId;
  final String fullName;
  final String mobile;
  final String email;
  final String project;
  final String bikeBrand;
  final String bikeOwner;
  final String workLocation;
  final String status;
  final String rejectionReason;
  final String profilePhotoFileId;

  RiderModel({
    required this.riderId,
    required this.fullName,
    required this.mobile,
    this.email = '',
    required this.project,
    required this.bikeBrand,
    required this.bikeOwner,
    required this.workLocation,
    required this.status,
    this.rejectionReason = '',
    this.profilePhotoFileId = '',
  });

  factory RiderModel.fromJson(Map<String, dynamic> json) {
    return RiderModel(
      riderId: (json['RiderID'] ?? '').toString(),
      fullName: (json['FullName'] ?? '').toString(),
      mobile: (json['Mobile'] ?? '').toString(),
      email: (json['Email'] ?? '').toString(),
      project: (json['Project'] ?? '').toString(),
      bikeBrand: (json['BikeBrand'] ?? '').toString(),
      bikeOwner: (json['BikeOwner'] ?? '').toString(),
      workLocation: (json['WorkLocation'] ?? '').toString(),
      status: (json['Status'] ?? '').toString(),
      rejectionReason: (json['RejectionReason'] ?? '').toString(),
      profilePhotoFileId: (json['ProfilePhotoFileID'] ?? '').toString(),
    );
  }
}

class AssignedBikeModel {
  final String bikeId;
  final String bikeBrand;
  final String bikeModel;
  final String registrationNumber;
  final String bikeOwner;
  final String workLocation;
  final int currentKm;
  final String assignedDate;
  final String bikeStatus;
  final String assignmentStatus;
  final bool hasMulkiya;
  final String mulkiyaExpiry;

  AssignedBikeModel({
    required this.bikeId,
    required this.bikeBrand,
    required this.bikeModel,
    required this.registrationNumber,
    required this.bikeOwner,
    required this.workLocation,
    required this.currentKm,
    required this.assignedDate,
    required this.bikeStatus,
    required this.assignmentStatus,
    required this.hasMulkiya,
    required this.mulkiyaExpiry,
  });

  factory AssignedBikeModel.fromJson(Map<String, dynamic> json) {
    return AssignedBikeModel(
      bikeId: (json['BikeID'] ?? '').toString(),
      bikeBrand: (json['BikeBrand'] ?? '').toString(),
      bikeModel: (json['BikeModel'] ?? '').toString(),
      registrationNumber: (json['RegistrationNumber'] ?? '').toString(),
      bikeOwner: (json['BikeOwner'] ?? '').toString(),
      workLocation: (json['WorkLocation'] ?? '').toString(),
      currentKm: int.tryParse((json['CurrentKM'] ?? '0').toString()) ?? 0,
      assignedDate: (json['AssignedDate'] ?? '').toString(),
      bikeStatus: (json['BikeStatus'] ?? '').toString(),
      assignmentStatus: (json['AssignmentStatus'] ?? '').toString(),
      hasMulkiya: json['HasMulkiya'] == true,
      mulkiyaExpiry: (json['MulkiyaExpiry'] ?? '').toString(),
    );
  }
}

class OilStatusRules {
  final int lastApprovedKm;
  final String lastApprovedDate;
  final String baselineSource;
  final int serviceInterval;
  final int eligibleAtKm;
  final int nextDueKm;
  final int warningAtKm;
  final int penaltyAtKm;
  final int penaltyAmount;
  final String currency;
  final bool hasPendingRequest;

  OilStatusRules({
    required this.lastApprovedKm,
    required this.lastApprovedDate,
    required this.baselineSource,
    required this.serviceInterval,
    required this.eligibleAtKm,
    required this.nextDueKm,
    required this.warningAtKm,
    required this.penaltyAtKm,
    required this.penaltyAmount,
    required this.currency,
    required this.hasPendingRequest,
  });

  factory OilStatusRules.fromJson(Map<String, dynamic> json) {
    return OilStatusRules(
      lastApprovedKm: int.tryParse((json['lastApprovedKm'] ?? 0).toString()) ?? 0,
      lastApprovedDate: (json['lastApprovedDate'] ?? '').toString(),
      baselineSource: (json['baselineSource'] ?? '').toString(),
      serviceInterval: int.tryParse((json['serviceInterval'] ?? 1500).toString()) ?? 1500,
      eligibleAtKm: int.tryParse((json['eligibleAtKm'] ?? 0).toString()) ?? 0,
      nextDueKm: int.tryParse((json['nextDueKm'] ?? 0).toString()) ?? 0,
      warningAtKm: int.tryParse((json['warningAtKm'] ?? 0).toString()) ?? 0,
      penaltyAtKm: int.tryParse((json['penaltyAtKm'] ?? 0).toString()) ?? 0,
      penaltyAmount: int.tryParse((json['penaltyAmount'] ?? 30).toString()) ?? 30,
      currency: (json['currency'] ?? 'AED').toString(),
      hasPendingRequest: json['hasPendingRequest'] == true,
    );
  }
}
