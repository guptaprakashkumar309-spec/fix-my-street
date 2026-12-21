import sqlite3
import os
import shutil
from datetime import datetime

ROOT_DIR = os.path.dirname(__file__)
DB_PATH = os.path.join(ROOT_DIR, 'fixmystreet.db')

# Vercel Serverless environment handler: /var/task is read-only, /tmp is writable
if os.environ.get('VERCEL') or os.environ.get('AWS_LAMBDA_FUNCTION_NAME'):
    tmp_db = '/tmp/fixmystreet.db'
    if not os.path.exists(tmp_db) and os.path.exists(DB_PATH):
        try:
            shutil.copyfile(DB_PATH, tmp_db)
        except Exception as e:
            pass
    DB_PATH = tmp_db

def get_db():
    global DB_PATH
    try:
        conn = sqlite3.connect(DB_PATH)
        conn.row_factory = sqlite3.Row
        return conn
    except sqlite3.OperationalError:
        tmp_db = '/tmp/fixmystreet.db'
        if DB_PATH != tmp_db:
            try:
                if os.path.exists(DB_PATH):
                    shutil.copyfile(DB_PATH, tmp_db)
            except Exception:
                pass
            DB_PATH = tmp_db
            conn = sqlite3.connect(DB_PATH)
            conn.row_factory = sqlite3.Row
            return conn
        raise

def init_db():
    conn = get_db()
    cursor = conn.cursor()

    cursor.execute('''
    CREATE TABLE IF NOT EXISTS users (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        name TEXT NOT NULL,
        email_or_phone TEXT UNIQUE NOT NULL,
        password TEXT NOT NULL,
        role TEXT NOT NULL DEFAULT 'citizen',
        department TEXT,
        ward TEXT DEFAULT 'Ward 12',
        civic_points INTEGER DEFAULT 100,
        created_at TEXT DEFAULT (datetime('now', 'localtime'))
    )
    ''')

    cursor.execute('''
    CREATE TABLE IF NOT EXISTS reports (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        user_id INTEGER DEFAULT 1,
        report_code TEXT NOT NULL,
        title TEXT NOT NULL,
        category TEXT NOT NULL,
        description TEXT NOT NULL,
        street_address TEXT NOT NULL,
        ward TEXT,
        landmark TEXT,
        lat REAL,
        lng REAL,
        image_url TEXT,
        status TEXT NOT NULL DEFAULT 'reported',
        confirmations_count INTEGER DEFAULT 0,
        department TEXT,
        assigned_team TEXT,
        target_resolution_date TEXT,
        reporter_name TEXT DEFAULT 'Resident',
        created_at TEXT DEFAULT (datetime('now', 'localtime')),
        updated_at TEXT DEFAULT (datetime('now', 'localtime')),
        FOREIGN KEY (user_id) REFERENCES users (id)
    )
    ''')

    cursor.execute('''
    CREATE TABLE IF NOT EXISTS timeline_events (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        report_id INTEGER NOT NULL,
        stage TEXT NOT NULL,
        title TEXT NOT NULL,
        title_hi TEXT,
        comment TEXT,
        comment_hi TEXT,
        actor TEXT NOT NULL,
        created_at TEXT DEFAULT (datetime('now', 'localtime')),
        FOREIGN KEY (report_id) REFERENCES reports (id) ON DELETE CASCADE
    )
    ''')

    cursor.execute('''
    CREATE TABLE IF NOT EXISTS confirmations (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        report_id INTEGER NOT NULL,
        client_id TEXT NOT NULL,
        created_at TEXT DEFAULT (datetime('now', 'localtime')),
        UNIQUE(report_id, client_id)
    )
    ''')

    cursor.execute('''
    CREATE TABLE IF NOT EXISTS password_resets (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        user_id INTEGER NOT NULL,
        email_or_phone TEXT NOT NULL,
        otp_code TEXT NOT NULL,
        expires_at INTEGER NOT NULL,
        used INTEGER DEFAULT 0,
        created_at TEXT DEFAULT (datetime('now', 'localtime')),
        FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
    )
    ''')

    migration_cols = [
        ("after_image_url", "TEXT"),
        ("citizen_verified", "INTEGER DEFAULT 0"),
        ("rating", "INTEGER"),
        ("feedback_comment", "TEXT"),
        ("verified_at", "TEXT"),
        ("priority", "TEXT DEFAULT 'normal'")
    ]
    for col_name, col_type in migration_cols:
        try:
            cursor.execute(f"ALTER TABLE reports ADD COLUMN {col_name} {col_type}")
        except Exception:
            pass

    conn.commit()
    conn.close()

def seed_sample_data():
    conn = get_db()
    cursor = conn.cursor()

    cursor.execute('SELECT COUNT(*) as count FROM users')
    u_count = cursor.fetchone()['count']
    if u_count == 0:
        cursor.execute('''
        INSERT INTO users (name, email_or_phone, password, role, department, ward, civic_points)
        VALUES 
        ('Rohan Deshmukh', 'rohan@citizen.in', 'pass123', 'citizen', NULL, 'Ward 12, Mathura', 160),
        ('Junior Engineer S. K. Sharma', 'pwd.officer@civic.gov.in', 'pass123', 'officer', 'Public Works Department (PWD)', 'Central Zone', 340),
        ('Sanitation Inspector R. Verma', 'sanitation.officer@civic.gov.in', 'pass123', 'officer', 'Nagar Nigam Solid Waste Wing', 'West Zone', 290),
        ('Assistant Engineer Vikas Gupta', 'water.officer@civic.gov.in', 'pass123', 'officer', 'Jal Sansthan / Water Authority', 'North Zone', 310),
        ('Electrical Inspector Amit Tyagi', 'power.officer@civic.gov.in', 'pass123', 'officer', 'Municipal Electricity & Lighting Cell', 'East Zone', 280),
        ('Municipal Commissioner Dr. A. K. Singhal', 'admin@fixmystreet.gov.in', 'admin123', 'admin', 'Municipal Headquarters', 'All Wards / HQ', 500)
        ''')
        conn.commit()

    cursor.execute('SELECT COUNT(*) as count FROM reports')
    count = cursor.fetchone()['count']
    if count > 0:
        conn.close()
        return

    sample_reports = [
        {
            "user_id": 1,
            "report_code": "#FMS-2024-1187",
            "title": "Large pothole on Station Road near Junction Gate 2",
            "category": "pothole",
            "description": "Deep asphalt crater roughly 2.5m wide and 8 inches deep right on the main approach road. Water accumulates during rain causing dangerous skidding for two-wheelers and autos.",
            "street_address": "Station Road, Dholi Pyau",
            "ward": "Station Area, Ward 12, Mathura",
            "landmark": "Near Junction Railway Station Gate No. 2",
            "lat": 27.4801,
            "lng": 77.6738,
            "image_url": "/static/images/pothole.svg",
            "status": "inspected",
            "confirmations_count": 28,
            "department": "Public Works Department (PWD)",
            "assigned_team": "Rapid Road Repair Squad #4",
            "target_resolution_date": "Within 7 days",
            "reporter_name": "Rohan Deshmukh",
            "created_at": "2 days ago",
            "updated_at": "Today, 10:30 AM",
            "timeline": [
                {
                    "stage": "reported",
                    "title": "Report received",
                    "title_hi": "Report received",
                    "comment": "Your report has been received and logged in the system. Dispatched to Public Works Department (PWD).",
                    "comment_hi": "Your report has been received and logged in the system. Dispatched to Public Works Department (PWD).",
                    "actor": "Rohan Deshmukh (Citizen)",
                    "created_at": "2 days ago"
                },
                {
                    "stage": "inspected",
                    "title": "Inspection confirmed",
                    "title_hi": "Inspection confirmed",
                    "comment": "An inspection has been done on site by Junior Engineer S. K. Sharma. Surface repair and bitumen patch scheduled.",
                    "comment_hi": "An inspection has been done on site by Junior Engineer S. K. Sharma. Surface repair and bitumen patch scheduled.",
                    "actor": "Junior Engineer S. K. Sharma (PWD)",
                    "created_at": "Today, 10:30 AM"
                }
            ]
        },
        {
            "user_id": 1,
            "report_code": "#FMS-2024-1188",
            "title": "Street light not working on Krishna Nagar Main Road",
            "category": "streetlight",
            "description": "3 streetlights between Pole #14 and #17 have been completely dark for over 4 days. The road is pitch dark after 7 PM, creating safety concerns for pedestrians and shoppers.",
            "street_address": "Krishna Nagar Main Market Road",
            "ward": "Krishna Nagar, Ward 4, Mathura",
            "landmark": "Opposite SBI Branch",
            "lat": 27.4980,
            "lng": 77.6820,
            "image_url": "/static/images/streetlight.svg",
            "status": "reported",
            "confirmations_count": 14,
            "department": "Municipal Electricity & Lighting Cell",
            "assigned_team": "Pending Assignment",
            "target_resolution_date": "Within 14 days",
            "reporter_name": "Priya Sen",
            "created_at": "3 days ago",
            "updated_at": "3 days ago",
            "timeline": [
                {
                    "stage": "reported",
                    "title": "Report received",
                    "title_hi": "Report received",
                    "comment": "Streetlight outage logged with photo and GPS location coordinates.",
                    "comment_hi": "Streetlight outage logged with photo and GPS location coordinates.",
                    "actor": "Priya Sen (Citizen)",
                    "created_at": "3 days ago"
                }
            ]
        },
        {
            "user_id": 1,
            "report_code": "#FMS-2024-1189",
            "title": "Overflowing community garbage bin near Sadar Bazar",
            "category": "garbage",
            "description": "Green community waste dumpster overflowing for multiple days. Stray cattle and animals scattering trash on walking path. Needs immediate cleanup and replacement.",
            "street_address": "Sadar Bazar Commercial Lane",
            "ward": "Sadar Bazar, Ward 7, Agra",
            "landmark": "Near Post Office Chowk",
            "lat": 27.1600,
            "lng": 78.0100,
            "image_url": "/static/images/garbage.svg",
            "after_image_url": "/static/images/after-clean.svg",
            "status": "resolved",
            "confirmations_count": 42,
            "priority": "high",
            "department": "Nagar Nigam Solid Waste Wing",
            "assigned_team": "Sanitation Zone 2 Compactor Squad",
            "target_resolution_date": "Resolved",
            "reporter_name": "Karan Malhotra",
            "created_at": "4 days ago",
            "updated_at": "Yesterday, 4:00 PM",
            "timeline": [
                {
                    "stage": "reported",
                    "title": "Report received",
                    "title_hi": "Report received",
                    "comment": "High community priority report logged.",
                    "comment_hi": "High community priority report logged.",
                    "actor": "Karan Malhotra (Citizen)",
                    "created_at": "4 days ago"
                },
                {
                    "stage": "inspected",
                    "title": "Inspection confirmed",
                    "title_hi": "Inspection confirmed",
                    "comment": "Sanitation supervisor verified bin overflow.",
                    "comment_hi": "Sanitation supervisor verified bin overflow.",
                    "actor": "Sanitation Inspector R. Verma",
                    "created_at": "3 days ago"
                },
                {
                    "stage": "in_progress",
                    "title": "Compaction Truck Dispatched",
                    "title_hi": "Compaction Truck Dispatched",
                    "comment": "Zone 2 hydraulic truck cleared the bin and disinfected ground area.",
                    "comment_hi": "Zone 2 hydraulic truck cleared the bin and disinfected ground area.",
                    "actor": "Truck #14 Crew",
                    "created_at": "2 days ago"
                },
                {
                    "stage": "resolved",
                    "title": "Issue Fixed & Cleared",
                    "title_hi": "Issue Fixed & Cleared",
                    "comment": "Area completely clean and second 240L bin added to prevent future overflow.",
                    "comment_hi": "Area completely clean and second 240L bin added to prevent future overflow.",
                    "actor": "Sanitation Inspector R. Verma",
                    "created_at": "Yesterday, 4:00 PM"
                }
            ]
        },
        {
            "user_id": 1,
            "report_code": "#FMS-2024-1190",
            "title": "Water pipeline leakage flooding main commercial road",
            "category": "water",
            "description": "Potable drinking water pipe damaged under sidewalk curb. Clean water gushing out onto road and eroding pavement foundation.",
            "street_address": "Sector 18 Commercial Hub Road",
            "ward": "Sector 18, Ward 9, Noida (Delhi NCR)",
            "landmark": "Near Metro Station Pillar 42",
            "lat": 28.5700,
            "lng": 77.3200,
            "image_url": "/static/images/water.svg",
            "status": "in_progress",
            "confirmations_count": 35,
            "department": "Jal Sansthan / Water Authority",
            "assigned_team": "Pipeline Emergency Repair Crew #2",
            "target_resolution_date": "Within 3 days",
            "reporter_name": "Sunita Rao",
            "created_at": "5 days ago",
            "updated_at": "Today, 8:45 AM",
            "timeline": [
                {
                    "stage": "reported",
                    "title": "Report received",
                    "title_hi": "Report received",
                    "comment": "Water line leak logged with high urgency tag.",
                    "comment_hi": "Water line leak logged with high urgency tag.",
                    "actor": "Sunita Rao (Citizen)",
                    "created_at": "5 days ago"
                },
                {
                    "stage": "inspected",
                    "title": "Valve Isolated & Inspected",
                    "title_hi": "Valve Isolated & Inspected",
                    "comment": "Emergency pressure valve isolated to stem wastage. Underground joint exposed.",
                    "comment_hi": "Emergency pressure valve isolated to stem wastage. Underground joint exposed.",
                    "actor": "Line Inspector",
                    "created_at": "3 days ago"
                },
                {
                    "stage": "in_progress",
                    "title": "Pipe sleeve replacement underway",
                    "title_hi": "Pipe sleeve replacement underway",
                    "comment": "Excavation completed. 4-inch ductile collar replacement and welding in progress.",
                    "comment_hi": "Excavation completed. 4-inch ductile collar replacement and welding in progress.",
                    "actor": "Repair Squad #2",
                    "created_at": "Today, 8:45 AM"
                }
            ]
        },
        {
            "user_id": 1,
            "report_code": "#FMS-2024-1191",
            "title": "Broken walkway pavement & paver blocks",
            "category": "footpath",
            "description": "Paver tiles have sunk and cracked creating severe trip hazard for morning walkers and elderly pedestrians heading towards the park.",
            "street_address": "Hazratganj Heritage Walkway",
            "ward": "Hazratganj, Ward 2, Lucknow",
            "landmark": "Near GPO Roundabout",
            "lat": 26.8500,
            "lng": 80.9400,
            "image_url": "/static/images/footpath.svg",
            "status": "inspected",
            "confirmations_count": 19,
            "department": "Municipal Corporation Public Spaces Wing",
            "assigned_team": "Civil Masonry Squad",
            "target_resolution_date": "Within 7 days",
            "reporter_name": "Vikram Seth",
            "created_at": "6 days ago",
            "updated_at": "Yesterday, 11:15 AM",
            "timeline": [
                {
                    "stage": "reported",
                    "title": "Report received",
                    "title_hi": "Report received",
                    "comment": "Pavement hazard logged by local resident.",
                    "comment_hi": "Pavement hazard logged by local resident.",
                    "actor": "Vikram Seth (Citizen)",
                    "created_at": "6 days ago"
                },
                {
                    "stage": "inspected",
                    "title": "Inspection confirmed",
                    "title_hi": "Inspection confirmed",
                    "comment": "Civil engineer surveyed 15-meter broken pavement stretch. Interlocking blocks ordered.",
                    "comment_hi": "Civil engineer surveyed 15-meter broken pavement stretch. Interlocking blocks ordered.",
                    "actor": "Civil Maintenance Officer",
                    "created_at": "Yesterday, 11:15 AM"
                }
            ]
        }
    ]

    for item in sample_reports:
        timeline = item.pop("timeline")
        cursor.execute('''
        INSERT INTO reports (
            user_id, report_code, title, category, description, street_address, ward, landmark,
            lat, lng, image_url, after_image_url, status, confirmations_count, priority,
            department, assigned_team, target_resolution_date, reporter_name,
            created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ''', (
            item.get("user_id", 1), item["report_code"], item["title"], item["category"], item["description"],
            item["street_address"], item["ward"], item["landmark"], item["lat"], item["lng"],
            item["image_url"], item.get("after_image_url"), item["status"], item["confirmations_count"],
            item.get("priority", "high" if item["confirmations_count"] >= 20 else "normal"),
            item["department"], item["assigned_team"], item["target_resolution_date"],
            item["reporter_name"], item["created_at"], item["updated_at"]
        ))
        report_id = cursor.lastrowid

        for event in timeline:
            cursor.execute('''
            INSERT INTO timeline_events (
                report_id, stage, title, title_hi, comment, comment_hi, actor, created_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
            ''', (
                report_id, event["stage"], event["title"], event.get("title_hi"),
                event["comment"], event.get("comment_hi"), event["actor"], event["created_at"]
            ))

    conn.commit()
    conn.close()
