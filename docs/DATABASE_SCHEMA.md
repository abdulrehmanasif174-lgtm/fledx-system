# FLEDX Operations System — Database & Google Drive Schema

## 1. Central Google Spreadsheet
- **Spreadsheet ID**: `1VqPmA_P8tn2XsDZEegXUuKRbo4wGNStilxuPuduVIaQ`
- **Timezone**: `Asia/Dubai`
- **Currency**: `AED`
- **Rule**: All four apps read and write strictly through this single central spreadsheet. No duplicate spreadsheets or independent local databases are permitted for primary persistence. `Handover` and `Receiving` tables are strictly append-only.

---

## 2. Core & Extended Google Sheets Tabs

### 1. `Riders`
`RiderID`, `FullName`, `Mobile`, `Email`, `Project`, `BikeBrand`, `BikeOwner`, `WorkLocation`, `ProfilePhotoFileID`, `PINHash`, `Status`, `RegistrationDate`, `ApprovedBy`, `ApprovalDate`, `RejectionReason`, `LastLogin`, `CreatedAt`, `UpdatedAt`

### 2. `Bikes`
`BikeID`, `BikeBrand`, `BikeModel`, `RegistrationNumber`, `ChassisNumber`, `EngineNumber`, `CurrentKM`, `BikeStatus`, `BikeOwner`, `WorkLocation`, `ParkingLocation`, `MulkiyaFileID`, `MulkiyaExpiry`, `Mulkiya_Expiry_Date`, `Mulkiya_Status` (`VALID` | `EXPIRING_SOON` | `URGENT` | `EXPIRED` | `NOT_UPLOADED`), `Days_To_Expiry`, `Indicator_Color`, `CreatedAt`, `UpdatedAt`

### 3. `Handover` *(Append-Only)*
`HandoverID`, `RiderID`, `RiderName`, `BikeID`, `RegistrationNumber`, `BikeBrand`, `BikeOwner`, `Project`, `WorkLocation`, `MulkiyaGiven`, `HelmetGiven`, `BikePhotoFileID`, `HandoverDate`, `HandoverTime`, `AdminEmail`, `Remarks`, `CreatedAt`

### 4. `Receiving` *(Append-Only)*
`ReceivingID`, `RiderID`, `RiderName`, `BikeID`, `RegistrationNumber`, `ReceivingDate`, `ReceivingTime`, `MulkiyaReturned`, `HelmetReturned`, `BikeCondition`, `DamageChecklist`, `MissingItemsChecklist`, `PenaltyProposed`, `PenaltyAmount`, `PenaltyReason`, `NextBikeStatus`, `ParkingLocation`, `PhotoFileIDs`, `AdminEmail`, `Remarks`, `CreatedAt`

### 5. `Live_Assigned_Bikes`
`AssignmentID`, `RiderID`, `RiderName`, `BikeID`, `BikeBrand`, `RegistrationNumber`, `WorkLocation`, `AssignedDate`, `AssignmentStatus`, `UpdatedAt`

### 6. `Documents`
`DocumentID`, `RiderID`, `BikeID`, `DocumentType`, `DriveFileID`, `File_ID`, `Drive_View_Link`, `Drive_Download_Link`, `FileName`, `UploadDate`, `ExpiryDate`, `ReviewStatus`, `Document_Status` (`ACTIVE` | `REPLACED`), `IsReplaced`, `PreviousDocumentID`, `ReplacedAt`, `ReplacedBy`, `ReplacedByDocID`, `AdminRemarks`, `ReviewedBy`, `ReviewedAt`

### 7. `Bike_Inspections`
`InspectionID`, `BikeID`, `RegistrationNumber`, `BikeBrand`, `InspectionResult`, `IssueChecklist`, `Description`, `Remarks`, `NextBikeStatus`, `PhotoFileIDs`, `InspectedBy`, `InspectionDate`, `CreatedAt`

### 8. `Maintenance_History`
`MaintenanceID`, `BikeID`, `RegistrationNumber`, `InspectionID`, `IssueSummary`, `Status`, `ReportedBy`, `ResolvedBy`, `ResolvedAt`, `ResolutionNotes`, `CreatedAt`

### 9. `Projects` *(Canonical Dropdowns)*
`ProjectID`, `ProjectName`, `IsActive`  
Seeded values: `NOON FOOD`, `KEETA`, `CAREEM`, `AMAZON`, `CAREFOUR`, `TALABAT`, `NOON MINUTES`, `LULU`

### 10. `Bike_Brands`
`BrandID`, `BrandName`, `IsActive`

### 11. `Bike_Owners`
`OwnerID`, `OwnerName`, `IsActive`

### 12. `Work_Locations`
`LocationID`, `LocationName`, `IsActive`  
Includes parking locations: `HALA CARS`, `ABU DHABI`, `MADINA ZAYED`, `DUBAI`, `AL AIN`

### 13. `Penalty_Records`
`PenaltyID`, `Source`, `ReferenceID`, `RiderID`, `RiderName`, `BikeID`, `RegistrationNumber`, `ProposedAmount`, `FinalAmount`, `Reason`, `ApprovalStatus`, `ProposedBy`, `ReviewedBy`, `ReviewedAt`, `AdminRemarks`, `CreatedAt`

### 14. `Oil_Change`
`Request_ID`, `Rider_ID`, `Bike_ID`, `Submitted_Current_KM`, `Last_Approved_Service_KM`, `KM_Difference`, `Request_Date`, `Request_Time`, `Admin_Status`, `Admin_ID`, `Admin_Approval_Date`, `Rejection_Reason`, `Mechanic_ID`, `Mechanic_Assigned_Date`, `Service_Start_Time`, `Actual_Service_KM`, `Service_Completion_Date`, `Oil_Type`, `Oil_Quantity`, `Service_Remarks`, `Invoice_Drive_File_ID`, `Final_Admin_Status`, `Final_Admin_ID`, `Final_Approval_Date`, `Final_Rejection_Reason`, `Updated_At`, `Workflow_Status`, `Rider_Name`, `Registration_Number`, `Mechanic_Name`, `Invoice_Number`, `Invoice_ID`, `Parts_Total_AED`, `Labour_Charge_AED`, `Additional_Charges_AED`, `Discount_AED`, `Grand_Total_AED`

### 15. `Requests`
`RequestID`, `RiderID`, `RequestType`, `Description`, `RequestDate`, `Status`, `AdminRemarks`, `UpdatedAt`

### 16. `Notifications`
`NotificationID`, `RiderID` *(or `'ADMIN'`)*, `Title`, `Message`, `NotificationType`, `IsRead`, `CreatedAt`

### 17. `Chat_Messages`
`MessageID`, `ConversationID`, `RiderID`, `SenderType`, `MessageText`, `AttachmentFileID`, `AttachmentType`, `SentAt`, `IsRead`, `MessageType`, `Latitude`, `Longitude`, `Address`, `GoogleMapsUrl`

### 18. `Admin_Users`
`AdminID`, `AdminName`, `AdminEmail`, `PasswordHash`, `Role`, `IsActive`, `CreatedAt`

### 19. `Settings`
`SettingKey`, `SettingValue`, `Description`

### 20. `Activity_Logs`
`LogID`, `UserType`, `UserID`, `Action`, `Description`, `Timestamp`

### 21. `Mechanics`
`MechanicID`, `FullName`, `Mobile`, `Email`, `Workshop`, `Specialization`, `Role`, `PIN`, `PasswordHash`, `Status`, `IsActive`, `CreatedBy`, `LastLogin`, `ResetAt`, `CreatedAt`, `UpdatedAt`

### 22. `Mechanic_Assignments`
`Assignment_ID`, `Request_ID`, `Bike_ID`, `Registration_Number`, `Rider_ID`, `Mechanic_ID`, `Mechanic_Name`, `Assigned_By`, `Assigned_At`, `Assignment_Status`, `Updated_At`, `Notes`

### 23. `Oil_Change_Parts` *(Admin-Controlled Master Catalogue)*
`Part_ID`, `Part_Name`, `Part_Code`, `Category`, `Description`, `Unit_Price_AED`, `Active_Status`, `Created_By`, `Created_At`, `Updated_By`, `Updated_At`

### 24. `Oil_Change_Part_Usage` *(Immutable Invoice Line Snapshots)*
`Usage_ID`, `Request_ID`, `Invoice_ID`, `Bike_ID`, `Rider_ID`, `Mechanic_ID`, `Part_ID`, `Part_Name_Snapshot`, `Category_Snapshot`, `Quantity`, `Unit_Price_Snapshot_AED`, `Line_Total_AED`, `Is_Approved_Item`, `Created_At`

### 25. `Parts_Price_History` *(Price Change Audit Log)*
`History_ID`, `Part_ID`, `Part_Name`, `Previous_Price_AED`, `New_Price_AED`, `Reason`, `Changed_By`, `Changed_At`

### 26. `Rider_Part_Requests`
`Part_Req_ID`, `Rider_ID`, `Rider_Name`, `Bike_ID`, `Registration_Number`, `Request_Type` (`CATALOGUE_PART` | `NEW_PART_PROPOSAL`), `Catalogue_Part_ID`, `Proposed_Part_Name`, `Proposed_Category`, `Problem_Description`, `Photo_File_ID`, `Workflow_Status` (`PENDING_ADMIN_APPROVAL` | `APPROVED` | `REJECTED`), `Admin_ID`, `Admin_Decision_Date`, `Approved_Part_ID`, `Approved_Official_Price_AED`, `Rejection_Reason`, `Created_At`, `Updated_At`

### 27. `Repair_Requests`
`Repair_Req_ID`, `Rider_ID`, `Rider_Name`, `Bike_ID`, `Registration_Number`, `Category`, `Issue_Summary`, `Description`, `Photo_File_ID`, `Part_Req_ID`, `Workflow_Status`, `Admin_ID`, `Admin_Notes`, `Assigned_Mechanic_ID`, `Created_At`, `Updated_At`

### 28. `Other_Part_Requests` *(Mechanic Unlisted Parts)*
`Other_Part_Req_ID`, `Request_ID`, `Mechanic_ID`, `Mechanic_Name`, `Bike_ID`, `Rider_ID`, `Proposed_Part_Name`, `Category`, `Quantity`, `Proposed_Price_AED`, `Justification`, `Workflow_Status`, `Admin_ID`, `Approved_Part_ID`, `Approved_Price_AED`, `Rejection_Reason`, `Admin_Decision_Date`, `Created_At`, `Updated_At`

### 29. `Oil_Change_Invoices` *(Itemized Billing & Drive Snapshot)*
`Invoice_ID`, `Invoice_Number`, `Request_ID`, `Rider_ID`, `Rider_Name`, `Bike_ID`, `Registration_Number`, `Mechanic_ID`, `Mechanic_Name`, `Service_Date`, `Actual_Service_KM`, `Parts_Total_AED`, `Labour_Charge_AED`, `Additional_Charges_AED`, `Discount_AED`, `Grand_Total_AED`, `Parts_Snapshot_JSON`, `Invoice_Status` (`PENDING_ADMIN_VERIFICATION` | `APPROVED` | `REJECTED`), `Drive_File_ID`, `Verified_By`, `Verified_At`, `Remarks`, `Created_At`, `Updated_At`

### 30. `Drive_Files` *(Verified Private Google Drive File Reference Registry)*
`File_ID`, `File_Name`, `Drive_File_ID`, `Drive_View_Link`, `Drive_Download_Link`, `File_Type`, `Related_Record_ID`, `Related_Rider_ID`, `Related_Bike_ID`, `Uploaded_By`, `Uploaded_At`, `Document_Status` (`ACTIVE` | `REPLACED`)

### 31. `Dashboard` *(Formula-Driven Executive KPI Tab)*
Live `COUNTIF` / `COUNTA` summary metrics (`Total Riders`, `Active Riders`, `Total Bikes`, `Available Bikes`, `Maintenance Bikes`, `Expiring Soon Mulkiyas`, `Expired Mulkiyas`, `Pending Approvals`, `Monthly Oil Change Spend (AED)`, `Monthly Parts Usage Spend (AED)`, `Total Active Drive Files`).

### Auxiliary Operational Tabs (Same Spreadsheet)
- `Oil_Baseline_KM`: `BaselineID`, `BikeID`, `RegistrationNumber`, `OldKM`, `ServiceDate`, `Notes`, `AddedBy`, `CreatedAt`
- `Emergency_Alerts`: `AlertID`, `RiderID`, `RiderName`, `BikeID`, `RegistrationNumber`, `AlertType`, `Description`, `MediaFileID`, `MediaType`, `Status`, `AdminRemarks`, `CreatedAt`, `Latitude`, `Longitude`, `Accuracy`, `Address`, `LocationTimestamp`, `GoogleMapsUrl`, `HasLocation`
- `Team_Contacts`: `ContactID`, `NameEnglish`, `NameArabic`, `DepartmentEnglish`, `DepartmentArabic`, `WhatsAppNumber`, `PhoneNumber`, `Status`, `DisplayOrder`, `CreatedAt`
- `Mechanic_Attendance`: `AttendanceID`, `MechanicID`, `MechanicName`, `Date`, `CheckInTime`, `CheckOutTime`, `BreakStartTime`, `BreakEndTime`, `DutyHours`, `Status`, `CreatedAt`
- `Mechanic_Jobs`: `JobID`, `MechanicID`, `MechanicName`, `BikeID`, `RegistrationNumber`, `RiderID`, `RiderName`, `IssueSummary`, `AdminInstructions`, `Status`, `RepairNotes`, `PhotoFileIDs`, `LaborCost`, `PartsCost`, `OilCost`, `TotalInvoice`, `InvoiceNotes`, `AssignedDate`, `CompletedDate`, `CreatedAt`
- `Mechanic_Overtime`: `OvertimeID`, `MechanicID`, `MechanicName`, `Date`, `StartTime`, `EndTime`, `TotalHours`, `Reason`, `ApprovalStatus`, `ApprovedBy`, `ApprovedAt`, `AdminRemarks`, `CreatedAt`

---

## 3. Private Google Drive Folder Hierarchy (`FLEDX/`)
All folders remain restricted (never publicly shared). Every saved upload is verified and indexed in `Drive_Files` (`File_Registry`). Access is mediated via session-authenticated backend calls:
1. `Rider_Profile_Photos`
2. `Bike_Photos`
3. `Mulkiya_Documents`
4. `Inspection_Photos`
5. `Receiving_Photos`
6. `Handover_Photos`
7. `Other_Documents`
8. `Chat_Attachments`
9. `Oil_Invoices`
10. `Oil_Change_Invoices`
11. `Parts_Request_Photos`
12. `Repair_Request_Photos`
13. `Emergency_Alerts`
