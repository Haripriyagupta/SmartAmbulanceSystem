-- Smart Ambulance System (RapidAid - Indore)
-- MySQL 8.0+ Relational Schema (compatible with MySQL Community Edition & MySQL Workbench)

CREATE DATABASE IF NOT EXISTS smart_ambulance_db
  CHARACTER SET utf8mb4
  COLLATE utf8mb4_unicode_ci;

USE smart_ambulance_db;

-- 1. Core Identity Table (USER, DRIVER, HOSPITAL, ADMIN)
CREATE TABLE IF NOT EXISTS users (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  role ENUM('USER', 'DRIVER', 'HOSPITAL', 'ADMIN') NOT NULL,
  name VARCHAR(120) NOT NULL,
  phone VARCHAR(20) NULL UNIQUE,
  email VARCHAR(160) NULL UNIQUE,
  password_hash VARCHAR(255) NOT NULL,
  status ENUM('ACTIVE', 'PENDING_VERIFICATION', 'SUSPENDED', 'REJECTED') NOT NULL DEFAULT 'ACTIVE',
  consent_at DATETIME NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  INDEX idx_users_role_status (role, status)
) ENGINE=InnoDB;

-- 2. Driver Profiles (Login via license_number + password)
CREATE TABLE IF NOT EXISTS drivers (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  user_id BIGINT UNSIGNED NOT NULL UNIQUE,
  license_number VARCHAR(40) NOT NULL UNIQUE,
  license_masked VARCHAR(40) NOT NULL,
  license_doc_ref VARCHAR(255) NULL,
  rc_doc_ref VARCHAR(255) NULL,
  verification_status ENUM('PENDING', 'VERIFIED', 'REJECTED') NOT NULL DEFAULT 'PENDING',
  verification_remarks VARCHAR(255) NULL,
  is_online TINYINT(1) NOT NULL DEFAULT 0,
  rating_avg DECIMAL(3,2) NOT NULL DEFAULT 5.00,
  trips_count INT UNSIGNED NOT NULL DEFAULT 0,
  warnings_count INT UNSIGNED NOT NULL DEFAULT 0,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT fk_drivers_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  INDEX idx_drivers_verification_online (verification_status, is_online)
) ENGINE=InnoDB;

-- 3. Ambulances (GPS coordinates, BLS/ALS class, equipment, atomic lock via availability + active_trip_id)
CREATE TABLE IF NOT EXISTS ambulances (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  driver_id BIGINT UNSIGNED NOT NULL,
  registration_number VARCHAR(32) NOT NULL UNIQUE,
  ambulance_type ENUM('BLS', 'ALS') NOT NULL DEFAULT 'BLS',
  provider_name VARCHAR(120) NULL,
  equipment_json JSON NOT NULL,
  availability ENUM('AVAILABLE', 'BUSY', 'OFFLINE', 'MAINTENANCE') NOT NULL DEFAULT 'OFFLINE',
  latitude DECIMAL(10,7) NULL,
  longitude DECIMAL(10,7) NULL,
  location_updated_at DATETIME NULL,
  is_simulated_gps TINYINT(1) NOT NULL DEFAULT 0,
  verified_at DATETIME NULL,
  active_trip_id BIGINT UNSIGNED NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT fk_ambulances_driver FOREIGN KEY (driver_id) REFERENCES drivers(id) ON DELETE CASCADE,
  INDEX idx_ambulances_avail_type (availability, ambulance_type, verified_at),
  INDEX idx_ambulances_geo (latitude, longitude)
) ENGINE=InnoDB;

-- 4. Hospitals (Indore verified facilities & coordinates)
CREATE TABLE IF NOT EXISTS hospitals (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  representative_user_id BIGINT UNSIGNED NOT NULL,
  name VARCHAR(180) NOT NULL,
  registration_number VARCHAR(80) NOT NULL UNIQUE,
  hospital_type ENUM('GOVT', 'PRIVATE') NOT NULL DEFAULT 'PRIVATE',
  address VARCHAR(255) NOT NULL,
  city VARCHAR(80) NOT NULL DEFAULT 'Indore',
  latitude DECIMAL(10,7) NOT NULL,
  longitude DECIMAL(10,7) NOT NULL,
  phone VARCHAR(25) NOT NULL,
  departments_json JSON NOT NULL,
  working_hours VARCHAR(120) NOT NULL DEFAULT '24x7 Emergency',
  verification_status ENUM('PENDING', 'VERIFIED', 'REJECTED') NOT NULL DEFAULT 'PENDING',
  emergency_status ENUM('OPEN', 'LIMITED', 'CLOSED') NOT NULL DEFAULT 'OPEN',
  rating_avg DECIMAL(3,2) NOT NULL DEFAULT 4.20,
  osm_id VARCHAR(64) NULL,
  data_source VARCHAR(80) NOT NULL DEFAULT 'DEMO_SEED',
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT fk_hospitals_rep FOREIGN KEY (representative_user_id) REFERENCES users(id) ON DELETE CASCADE,
  INDEX idx_hospitals_verify_status (verification_status, emergency_status),
  INDEX idx_hospitals_geo (latitude, longitude)
) ENGINE=InnoDB;

-- 5. Hospital Facility Snapshots (Timestamped staff updates for freshness scoring)
CREATE TABLE IF NOT EXISTS hospital_facilities (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  hospital_id BIGINT UNSIGNED NOT NULL,
  emergency_beds INT UNSIGNED NOT NULL DEFAULT 0,
  icu_beds INT UNSIGNED NOT NULL DEFAULT 0,
  ventilators INT UNSIGNED NOT NULL DEFAULT 0,
  trauma_care TINYINT(1) NOT NULL DEFAULT 0,
  cardiac_care TINYINT(1) NOT NULL DEFAULT 0,
  maternity_care TINYINT(1) NOT NULL DEFAULT 0,
  nicu TINYINT(1) NOT NULL DEFAULT 0,
  emergency_status ENUM('OPEN', 'LIMITED', 'CLOSED') NOT NULL DEFAULT 'OPEN',
  updated_by BIGINT UNSIGNED NOT NULL,
  notes VARCHAR(255) NULL,
  is_demo_data TINYINT(1) NOT NULL DEFAULT 0,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_hf_hospital FOREIGN KEY (hospital_id) REFERENCES hospitals(id) ON DELETE CASCADE,
  CONSTRAINT fk_hf_user FOREIGN KEY (updated_by) REFERENCES users(id),
  INDEX idx_hf_hospital_updated (hospital_id, updated_at DESC)
) ENGINE=InnoDB;

-- 6. Separate Medical History (Sensitive, consent-gated)
CREATE TABLE IF NOT EXISTS medical_history (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  user_id BIGINT UNSIGNED NOT NULL UNIQUE,
  blood_group VARCHAR(10) NULL,
  allergies_json JSON NOT NULL,
  chronic_conditions_json JSON NOT NULL,
  medications_json JSON NOT NULL,
  past_surgeries_json JSON NOT NULL,
  emergency_contact_name VARCHAR(120) NULL,
  emergency_contact_phone VARCHAR(20) NULL,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT fk_mh_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB;

-- 7. Emergency Requests (SOS & Normal Booking)
CREATE TABLE IF NOT EXISTS emergency_requests (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  requester_id BIGINT UNSIGNED NOT NULL,
  booking_mode ENUM('NORMAL', 'SOS') NOT NULL DEFAULT 'NORMAL',
  emergency_type ENUM('ACCIDENT', 'CARDIAC', 'PREGNANCY', 'GENERAL', 'OTHER') NOT NULL DEFAULT 'GENERAL',
  priority ENUM('NORMAL', 'HIGH', 'CRITICAL') NOT NULL DEFAULT 'NORMAL',
  recommended_ambulance_type ENUM('BLS', 'ALS') NOT NULL DEFAULT 'BLS',
  required_equipment_json JSON NOT NULL,
  preferred_hospital_type ENUM('ANY', 'GOVT', 'PRIVATE') NOT NULL DEFAULT 'ANY',
  pickup_latitude DECIMAL(10,7) NOT NULL,
  pickup_longitude DECIMAL(10,7) NOT NULL,
  pickup_address VARCHAR(255) NULL,
  description VARCHAR(500) NULL,
  consent_medical_share TINYINT(1) NOT NULL DEFAULT 0,
  status ENUM(
    'REQUESTED',
    'MATCHING',
    'OFFERED',
    'ACCEPTED',
    'DRIVER_EN_ROUTE',
    'DRIVER_ARRIVED',
    'PATIENT_ONBOARD',
    'HOSPITAL_NOTIFIED',
    'HOSPITAL_ACCEPTED',
    'HOSPITAL_DECLINED',
    'ARRIVED_AT_HOSPITAL',
    'COMPLETED',
    'CANCELLED',
    'EXPIRED'
  ) NOT NULL DEFAULT 'REQUESTED',
  fare_estimate DECIMAL(10,2) NULL,
  assigned_ambulance_id BIGINT UNSIGNED NULL,
  assigned_driver_id BIGINT UNSIGNED NULL,
  recommended_hospital_ids_json JSON NULL,
  rejected_driver_ids_json JSON NULL,
  suspicious_flag TINYINT(1) NOT NULL DEFAULT 0,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT fk_er_requester FOREIGN KEY (requester_id) REFERENCES users(id),
  INDEX idx_er_requester_created (requester_id, created_at DESC),
  INDEX idx_er_status_created (status, created_at DESC)
) ENGINE=InnoDB;

-- 8. Trips
CREATE TABLE IF NOT EXISTS trips (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  request_id BIGINT UNSIGNED NOT NULL UNIQUE,
  driver_id BIGINT UNSIGNED NOT NULL,
  ambulance_id BIGINT UNSIGNED NOT NULL,
  hospital_id BIGINT UNSIGNED NULL,
  hospital_ack_status ENUM('NONE', 'NOTIFIED', 'ACCEPTED', 'DECLINED') NOT NULL DEFAULT 'NONE',
  status ENUM(
    'ACCEPTED',
    'DRIVER_EN_ROUTE',
    'DRIVER_ARRIVED',
    'PATIENT_ONBOARD',
    'ARRIVED_AT_HOSPITAL',
    'COMPLETED',
    'CANCELLED'
  ) NOT NULL DEFAULT 'ACCEPTED',
  distance_km DECIMAL(8,2) NULL,
  eta_seconds INT UNSIGNED NULL,
  fare_amount DECIMAL(10,2) NULL,
  late_cancel_fee DECIMAL(10,2) NOT NULL DEFAULT 0.00,
  driver_ready_confirmed TINYINT(1) NOT NULL DEFAULT 0,
  cancellation_reason VARCHAR(255) NULL,
  started_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  patient_onboard_at DATETIME NULL,
  arrived_at DATETIME NULL,
  completed_at DATETIME NULL,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT fk_trips_request FOREIGN KEY (request_id) REFERENCES emergency_requests(id),
  CONSTRAINT fk_trips_driver FOREIGN KEY (driver_id) REFERENCES drivers(id),
  CONSTRAINT fk_trips_ambulance FOREIGN KEY (ambulance_id) REFERENCES ambulances(id),
  CONSTRAINT fk_trips_hospital FOREIGN KEY (hospital_id) REFERENCES hospitals(id),
  INDEX idx_trips_driver_created (driver_id, started_at DESC),
  INDEX idx_trips_status (status, updated_at DESC)
) ENGINE=InnoDB;

-- 9. Append-Only Trip Status Timeline
CREATE TABLE IF NOT EXISTS trip_status_logs (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  trip_id BIGINT UNSIGNED NOT NULL,
  status VARCHAR(40) NOT NULL,
  actor_user_id BIGINT UNSIGNED NOT NULL,
  latitude DECIMAL(10,7) NULL,
  longitude DECIMAL(10,7) NULL,
  note VARCHAR(255) NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_tsl_trip FOREIGN KEY (trip_id) REFERENCES trips(id) ON DELETE CASCADE,
  INDEX idx_tsl_trip_created (trip_id, created_at ASC)
) ENGINE=InnoDB;

-- 10. Family Share Tracking Links
CREATE TABLE IF NOT EXISTS share_links (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  request_id BIGINT UNSIGNED NOT NULL,
  token_hash VARCHAR(128) NOT NULL UNIQUE,
  expires_at DATETIME NOT NULL,
  revoked_at DATETIME NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_sl_request FOREIGN KEY (request_id) REFERENCES emergency_requests(id) ON DELETE CASCADE
) ENGINE=InnoDB;

-- 11. Notifications
CREATE TABLE IF NOT EXISTS notifications (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  recipient_user_id BIGINT UNSIGNED NULL,
  role_room VARCHAR(64) NULL,
  type VARCHAR(64) NOT NULL,
  title VARCHAR(160) NOT NULL,
  body VARCHAR(500) NOT NULL,
  payload_json JSON NULL,
  read_at DATETIME NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_notif_user_read (recipient_user_id, read_at, created_at DESC)
) ENGINE=InnoDB;

-- 12. Complaints & Feedback
CREATE TABLE IF NOT EXISTS complaints (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  submitted_by BIGINT UNSIGNED NOT NULL,
  target_type ENUM('DRIVER', 'HOSPITAL', 'USER', 'SYSTEM') NOT NULL,
  target_id BIGINT UNSIGNED NULL,
  trip_id BIGINT UNSIGNED NULL,
  category VARCHAR(80) NOT NULL,
  description TEXT NOT NULL,
  status ENUM('OPEN', 'IN_REVIEW', 'RESOLVED', 'DISMISSED') NOT NULL DEFAULT 'OPEN',
  assigned_admin_id BIGINT UNSIGNED NULL,
  resolution VARCHAR(500) NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  resolved_at DATETIME NULL,
  CONSTRAINT fk_comp_user FOREIGN KEY (submitted_by) REFERENCES users(id),
  INDEX idx_comp_status (status, created_at DESC)
) ENGINE=InnoDB;

-- 13. Ratings
CREATE TABLE IF NOT EXISTS ratings (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  trip_id BIGINT UNSIGNED NOT NULL,
  from_user_id BIGINT UNSIGNED NOT NULL,
  to_entity_type ENUM('DRIVER', 'HOSPITAL') NOT NULL,
  to_entity_id BIGINT UNSIGNED NOT NULL,
  score TINYINT UNSIGNED NOT NULL,
  review VARCHAR(500) NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uq_rating_trip_entity (trip_id, from_user_id, to_entity_type)
) ENGINE=InnoDB;

-- 14. Security & Admin Audit Logs (Append-only)
CREATE TABLE IF NOT EXISTS audit_logs (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  actor_user_id BIGINT UNSIGNED NULL,
  actor_role VARCHAR(20) NULL,
  action VARCHAR(80) NOT NULL,
  resource_type VARCHAR(60) NOT NULL,
  resource_id VARCHAR(64) NULL,
  details_json JSON NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_audit_resource (resource_type, resource_id, created_at DESC),
  INDEX idx_audit_actor (actor_user_id, created_at DESC)
) ENGINE=InnoDB;
