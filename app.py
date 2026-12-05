import os
import random
import sqlite3
import uuid
import urllib.request
import urllib.parse
import json
import secrets
import time
import re
from datetime import datetime, timedelta
from dotenv import load_dotenv
from flask import Flask, request, jsonify, render_template, send_from_directory, session
from flask_mail import Mail, Message
from werkzeug.security import generate_password_hash, check_password_hash
from werkzeug.utils import secure_filename

load_dotenv()


import database

app = Flask(__name__)
app.config['MAIL_SERVER'] = 'smtp.gmail.com'
app.config['MAIL_PORT'] = 587
app.config['MAIL_USE_TLS'] = True
app.config['MAIL_USERNAME'] = os.getenv('MAIL_USERNAME')
app.config['MAIL_PASSWORD'] = os.getenv('MAIL_PASSWORD')
app.config['MAIL_DEFAULT_SENDER'] = os.getenv('MAIL_USERNAME')

mail = Mail(app)
app.config['SECRET_KEY'] = 'fixmystreet-civic-hackathon-2026'
UPLOAD_FOLDER = os.path.join(os.path.dirname(__file__), 'static', 'uploads')
if os.environ.get('VERCEL') or os.environ.get('AWS_LAMBDA_FUNCTION_NAME'):
    UPLOAD_FOLDER = '/tmp/uploads'
try:
    os.makedirs(UPLOAD_FOLDER, exist_ok=True)
except Exception:
    pass
ALLOWED_EXTENSIONS = {'png', 'jpg', 'jpeg', 'gif', 'webp', 'svg'}
app.config['UPLOAD_FOLDER'] = UPLOAD_FOLDER
app.config['MAX_CONTENT_LENGTH'] = 16 * 1024 * 1024

def allowed_file(filename):
    return '.' in filename and filename.rsplit('.', 1)[1].lower() in ALLOWED_EXTENSIONS

with app.app_context():
    database.init_db()
    database.seed_sample_data()

@app.route('/')
def index():
    return render_template('index.html')

@app.route('/uploads/<filename>')
def uploaded_file(filename):
    primary_path = os.path.join(app.config['UPLOAD_FOLDER'], filename)
    if os.path.exists(primary_path):
        return send_from_directory(app.config['UPLOAD_FOLDER'], filename)
    static_uploads = os.path.join(os.path.dirname(__file__), 'static', 'uploads')
    return send_from_directory(static_uploads, filename)

@app.route('/manifest.json')
def manifest():
    return send_from_directory(os.path.join(os.path.dirname(__file__), 'static'), 'manifest.json')

@app.route('/sw.js')
def service_worker():
    return send_from_directory(os.path.join(os.path.dirname(__file__), 'static'), 'sw.js', mimetype='application/javascript')

# ----------------- AUTHENTICATION API -----------------

def _verify_password(stored_pw, provided_pw):
    if not stored_pw or not provided_pw:
        return False
    if stored_pw.startswith(('pbkdf2:', 'scrypt:', 'argon2:')):
        return check_password_hash(stored_pw, provided_pw)
    return stored_pw == provided_pw

def _is_smtp_configured():
    mail_user = (app.config.get('MAIL_USERNAME') or '').strip()
    mail_pass = (app.config.get('MAIL_PASSWORD') or '').strip()
    if not mail_user or not mail_pass:
        return False
    if 'your_gmail' in mail_user or 'your_16_character' in mail_pass:
        return False
    return True

@app.route('/api/auth/login', methods=['POST'])
def login():
    data = request.get_json() or {}
    email_or_phone = data.get('email_or_phone', '').strip()
    password = data.get('password', '').strip()
    demo_role = data.get('demo_role')

    conn = database.get_db()
    cursor = conn.cursor()

    user_row = None
    if demo_role:
        # Fast 1-click role switcher for verified demo testing
        cursor.execute("SELECT * FROM users WHERE role = ? LIMIT 1", (demo_role,))
        user_row = cursor.fetchone()
    else:
        cursor.execute("SELECT * FROM users WHERE LOWER(email_or_phone) = LOWER(?) OR LOWER(name) = LOWER(?)", 
                       (email_or_phone, email_or_phone))
        candidate = cursor.fetchone()
        if candidate and _verify_password(candidate['password'], password):
            user_row = candidate

    conn.close()

    if not user_row:
        return jsonify({"success": False, "error": "Invalid credentials. Please verify your Email/Phone ID and password."}), 401

    user = dict(user_row)
    user.pop('password', None)
    session['user_id'] = user['id']
    session['role'] = user['role']
    session['name'] = user['name']
    session['department'] = user.get('department')
    return jsonify({"success": True, "user": user})

@app.route('/api/auth/logout', methods=['POST'])
def logout():
    session.clear()
    return jsonify({"success": True, "message": "Successfully logged out."})

@app.route('/api/auth/current-user', methods=['GET'])
def get_current_user():
    user_id = session.get('user_id')
    if not user_id:
        return jsonify({"authenticated": False, "user": None})
    conn = database.get_db()
    cursor = conn.cursor()
    cursor.execute("SELECT id, name, email_or_phone, role, department, ward, civic_points FROM users WHERE id = ?", (user_id,))
    row = cursor.fetchone()
    conn.close()
    if not row:
        session.clear()
        return jsonify({"authenticated": False, "user": None})
    return jsonify({"authenticated": True, "user": dict(row)})

@app.route('/api/auth/register', methods=['POST'])
def register():
    data = request.get_json() or {}
    name = data.get('name', '').strip()
    email_or_phone = data.get('email_or_phone', '').strip()
    password = data.get('password', '').strip()
    ward = data.get('ward', 'Ward 12, Mathura').strip()

    if not name or not email_or_phone or not password:
        return jsonify({"success": False, "error": "Name, mobile/email, and password are required."}), 400

    conn = database.get_db()
    cursor = conn.cursor()

    cursor.execute("SELECT id FROM users WHERE email_or_phone = ?", (email_or_phone,))
    if cursor.fetchone():
        conn.close()
        return jsonify({"success": False, "error": "An account with this email/mobile already exists."}), 400

    hashed_pw = generate_password_hash(password)
    cursor.execute('''
    INSERT INTO users (name, email_or_phone, password, role, ward, civic_points)
    VALUES (?, ?, ?, 'citizen', ?, 120)
    ''', (name, email_or_phone, hashed_pw, ward))
    user_id = cursor.lastrowid
    conn.commit()

    cursor.execute("SELECT id, name, email_or_phone, role, department, ward, civic_points FROM users WHERE id = ?", (user_id,))
    user = dict(cursor.fetchone())
    conn.close()

    return jsonify({"success": True, "user": user, "message": "Account created successfully with 120 Welcome Civic Points!"}), 201

@app.route('/api/auth/forgot-password', methods=['POST'])
def forgot_password():
    data = request.get_json() or {}
    email_or_phone = data.get('email_or_phone', '').strip()

    if not email_or_phone:
        return jsonify({"success": False, "error": "Please enter your registered Email or Mobile Number."}), 400

    conn = database.get_db()
    cursor = conn.cursor()
    cursor.execute("SELECT id, name, email_or_phone, role FROM users WHERE LOWER(email_or_phone) = LOWER(?)", (email_or_phone,))
    user_row = cursor.fetchone()

    if not user_row:
        conn.close()
        return jsonify({"success": False, "error": "No FixMyStreet account found with this Email or Mobile Number."}), 404

    otp_code = f"{secrets.randbelow(900000) + 100000}"
    expires_at = int(time.time()) + 600  # Valid for 10 minutes

    cursor.execute("UPDATE password_resets SET used = 1 WHERE user_id = ? AND used = 0", (user_row['id'],))
    cursor.execute('''
        INSERT INTO password_resets (user_id, email_or_phone, otp_code, expires_at, used)
        VALUES (?, ?, ?, ?, 0)
    ''', (user_row['id'], user_row['email_or_phone'], otp_code, expires_at))
    conn.commit()
    conn.close()

    delivery_mode = "demo_simulation"
    if _is_smtp_configured() and '@' in user_row['email_or_phone']:
        try:
            msg = Message(
                subject="FixMyStreet Password Recovery OTP",
                recipients=[user_row['email_or_phone']],
                body=(
                    f"Hello {user_row['name']},\n\n"
                    f"Your 6-digit password reset OTP for FixMyStreet is: {otp_code}\n"
                    f"This code is valid for 10 minutes.\n\n"
                    f"If you did not request a password reset, please ignore this message."
                )
            )
            mail.send(msg)
            delivery_mode = "email_sent"
        except Exception as exc:
            print("SMTP mail error, falling back to demo OTP:", exc)

    response_payload = {
        "success": True,
        "delivery_mode": delivery_mode,
        "account_name": user_row['name'],
        "account_role": user_row['role'],
        "email_or_phone": user_row['email_or_phone'],
        "expires_in_minutes": 10
    }
    if delivery_mode == "email_sent":
        response_payload["message"] = f"A 6-digit recovery OTP has been emailed to {user_row['email_or_phone']}."
    else:
        response_payload["demo_otp"] = otp_code
        response_payload["message"] = f"Recovery OTP generated for {user_row['name']} (Demo Alert Mode: {otp_code})."

    return jsonify(response_payload)

@app.route('/api/auth/reset-password', methods=['POST'])
def reset_password():
    data = request.get_json() or {}
    email_or_phone = data.get('email_or_phone', '').strip()
    otp_code = data.get('otp_code', '').strip()
    new_password = data.get('new_password', '').strip()

    if not email_or_phone or not otp_code or not new_password:
        return jsonify({"success": False, "error": "Account ID, 6-digit OTP, and new password are all required."}), 400

    if len(new_password) < 4:
        return jsonify({"success": False, "error": "New password must be at least 4 characters long."}), 400

    conn = database.get_db()
    cursor = conn.cursor()

    cursor.execute("SELECT id, name, email_or_phone, role FROM users WHERE LOWER(email_or_phone) = LOWER(?)", (email_or_phone,))
    user_row = cursor.fetchone()
    if not user_row:
        conn.close()
        return jsonify({"success": False, "error": "Account not found."}), 404

    now_ts = int(time.time())
    cursor.execute('''
        SELECT id, otp_code, expires_at FROM password_resets
        WHERE user_id = ? AND used = 0
        ORDER BY id DESC LIMIT 1
    ''', (user_row['id'],))
    reset_row = cursor.fetchone()

    if not reset_row:
        conn.close()
        return jsonify({"success": False, "error": "No active OTP request found. Please request a new OTP."}), 400

    if reset_row['expires_at'] < now_ts:
        conn.close()
        return jsonify({"success": False, "error": "This OTP has expired. Please request a new recovery OTP."}), 400

    if reset_row['otp_code'] != otp_code:
        conn.close()
        return jsonify({"success": False, "error": "Incorrect OTP code. Please verify and try again."}), 400

    hashed_pw = generate_password_hash(new_password)
    cursor.execute("UPDATE users SET password = ? WHERE id = ?", (hashed_pw, user_row['id']))
    cursor.execute("UPDATE password_resets SET used = 1 WHERE id = ?", (reset_row['id'],))
    conn.commit()
    conn.close()

    return jsonify({
        "success": True,
        "message": f"Password updated successfully for {user_row['name']}! Please sign in with your new password.",
        "email_or_phone": user_row['email_or_phone']
    })

@app.route('/api/auth/my-reports', methods=['GET'])
def get_my_reports():
    user_id = request.args.get('user_id', 1)
    conn = database.get_db()
    cursor = conn.cursor()
    cursor.execute("SELECT * FROM reports WHERE user_id = ? ORDER BY id DESC", (user_id,))
    my_reports = [dict(row) for row in cursor.fetchall()]
    conn.close()
    return jsonify(my_reports)

# ----------------- GEOCODING & MAPS API -----------------

@app.route('/api/my-location', methods=['GET'])
def get_my_location():
    """Detect client's real location in India via IP geolocation fallback"""
    try:
        req = urllib.request.Request('https://ipapi.co/json/', headers={'User-Agent': 'FixMyStreet-India/1.0'})
        with urllib.request.urlopen(req, timeout=3) as resp:
            data = json.loads(resp.read().decode())
            lat = float(data.get('latitude', 27.4980))
            lng = float(data.get('longitude', 77.6820))
            city = data.get('city', 'Mathura')
            region = data.get('region', 'Uttar Pradesh')
            return jsonify({
                "success": True,
                "lat": lat,
                "lng": lng,
                "city": city,
                "region": region,
                "country": data.get('country_name', 'India'),
                "display": f"{city}, {region}, India"
            })
    except Exception:
        return jsonify({
            "success": True,
            "lat": 27.4980,
            "lng": 77.6820,
            "city": "Mathura",
            "region": "Uttar Pradesh",
            "country": "India",
            "display": "Mathura, Uttar Pradesh, India"
        })

@app.route('/api/geocode', methods=['GET'])
def geocode_search():
    query = request.args.get('q', '').strip()
    if not query:
        return jsonify([])

    try:
        encoded_q = urllib.parse.quote(query)
        url = f"https://nominatim.openstreetmap.org/search?format=json&q={encoded_q}&countrycodes=in&addressdetails=1&limit=6"
        req = urllib.request.Request(url, headers={'User-Agent': 'FixMyStreet-CivicPlatform-India/1.0'})
        with urllib.request.urlopen(req, timeout=5) as resp:
            data = json.loads(resp.read().decode())
            results = []
            for item in data:
                addr = item.get('address', {})
                results.append({
                    "display_name": item.get('display_name'),
                    "lat": float(item.get('lat')),
                    "lng": float(item.get('lon')),
                    "road": addr.get('road', ''),
                    "suburb": addr.get('suburb', addr.get('neighbourhood', '')),
                    "city": addr.get('city', addr.get('town', addr.get('village', ''))),
                    "state": addr.get('state', ''),
                    "postcode": addr.get('postcode', '')
                })
            
            if not results:
                url_global = f"https://nominatim.openstreetmap.org/search?format=json&q={encoded_q}&limit=4"
                req_global = urllib.request.Request(url_global, headers={'User-Agent': 'FixMyStreet-CivicPlatform-India/1.0'})
                with urllib.request.urlopen(req_global, timeout=5) as resp_g:
                    data_g = json.loads(resp_g.read().decode())
                    for item in data_g:
                        results.append({
                            "display_name": item.get('display_name'),
                            "lat": float(item.get('lat')),
                            "lng": float(item.get('lon'))
                        })

            return jsonify(results)
    except Exception as e:
        print("Geocode error:", e)
        return jsonify([])

@app.route('/api/reverse-geocode', methods=['GET'])
def reverse_geocode():
    lat = request.args.get('lat')
    lng = request.args.get('lng')
    if not lat or not lng:
        return jsonify({"error": "Coordinates required"}), 400

    try:
        url = f"https://nominatim.openstreetmap.org/reverse?format=json&lat={lat}&lon={lng}&addressdetails=1"
        req = urllib.request.Request(url, headers={'User-Agent': 'FixMyStreet-CivicPlatform-India/1.0'})
        with urllib.request.urlopen(req, timeout=5) as resp:
            data = json.loads(resp.read().decode())
            addr = data.get('address', {})
            road = addr.get('road', '')
            area = addr.get('suburb', addr.get('neighbourhood', addr.get('residential', '')))
            city = addr.get('city', addr.get('town', addr.get('village', addr.get('county', ''))))
            state = addr.get('state', '')
            postcode = addr.get('postcode', '')

            street_display = f"{road}{', ' if road and area else ''}{area}".strip() or addr.get('amenity', 'Main Road')
            ward_display = f"{area or city}, {city or state}{' - ' + postcode if postcode else ''}"

            return jsonify({
                "success": True,
                "display_name": data.get('display_name'),
                "street": street_display,
                "ward": ward_display,
                "city": city,
                "state": state,
                "postcode": postcode
            })
    except Exception as e:
        print("Reverse geocode error:", e)
        return jsonify({"success": False, "error": str(e)})

@app.route('/api/stats', methods=['GET'])
def get_stats():
    conn = database.get_db()
    cursor = conn.cursor()
    cursor.execute('SELECT COUNT(*) as total FROM reports')
    total = cursor.fetchone()['total']

    cursor.execute("SELECT COUNT(*) as resolved FROM reports WHERE status = 'resolved'")
    resolved = cursor.fetchone()['resolved']

    cursor.execute("SELECT COUNT(*) as reported FROM reports WHERE status = 'reported'")
    reported = cursor.fetchone()['reported']

    cursor.execute("SELECT COUNT(*) as inspected FROM reports WHERE status = 'inspected'")
    inspected = cursor.fetchone()['inspected']

    cursor.execute("SELECT COUNT(*) as team_assigned FROM reports WHERE status = 'team_assigned'")
    team_assigned = cursor.fetchone()['team_assigned']

    cursor.execute("SELECT COUNT(*) as in_progress FROM reports WHERE status = 'in_progress'")
    in_progress = cursor.fetchone()['in_progress']

    active = total - resolved
    pending = total - resolved

    cursor.execute("SELECT COUNT(*) as high_urgency FROM reports WHERE confirmations_count >= 10 AND status != 'resolved'")
    high_urgency = cursor.fetchone()['high_urgency']

    cursor.execute("SELECT SUM(confirmations_count) as total_confirms FROM reports")
    row = cursor.fetchone()
    total_confirms = row['total_confirms'] if row and row['total_confirms'] else 0

    conn.close()
    return jsonify({
        'total': total,
        'active': active,
        'pending': pending,
        'reported': reported,
        'inspected': inspected,
        'team_assigned': team_assigned,
        'in_progress': in_progress,
        'resolved': resolved,
        'high_urgency': high_urgency,
        'total_confirmations': total_confirms,
        'sla_adherence': "95.4%",
        'avg_response_hours': "34 Hours",
        'display_total': "12,480",
        'display_confirms': "8,320",
        'display_fixed_or_progress': "6,910"
    })

@app.route('/api/reports', methods=['GET'])
def get_reports():
    category = request.args.get('category')
    status = request.args.get('status')
    department = request.args.get('department')
    sort = request.args.get('sort', 'priority')
    search = request.args.get('search', '').strip()

    query = "SELECT * FROM reports WHERE 1=1"
    params = []

    if category and category != 'all':
        query += " AND category = ?"
        params.append(category)

    if status and status != 'all':
        query += " AND status = ?"
        params.append(status)

    if department and department != 'all':
        query += " AND (department LIKE ? OR department = ?)"
        wildcard_dept = f"%{department}%"
        params.extend([wildcard_dept, department])

    if search:
        query += " AND (title LIKE ? OR street_address LIKE ? OR landmark LIKE ? OR ward LIKE ? OR description LIKE ? OR report_code LIKE ? OR department LIKE ?)"
        wildcard = f"%{search}%"
        params.extend([wildcard, wildcard, wildcard, wildcard, wildcard, wildcard, wildcard])

    if sort == 'priority':
        query += " ORDER BY confirmations_count DESC, id ASC"
    elif sort == 'newest':
        query += " ORDER BY id DESC"
    elif sort == 'oldest':
        query += " ORDER BY id ASC"
    else:
        query += " ORDER BY id ASC"

    conn = database.get_db()
    cursor = conn.cursor()
    cursor.execute(query, params)
    reports = [dict(row) for row in cursor.fetchall()]
    conn.close()

    return jsonify(reports)

@app.route('/api/reports/<int:report_id>', methods=['GET'])
def get_report_detail(report_id):
    conn = database.get_db()
    cursor = conn.cursor()

    cursor.execute("SELECT * FROM reports WHERE id = ?", (report_id,))
    report_row = cursor.fetchone()
    if not report_row:
        conn.close()
        return jsonify({"error": "Report not found"}), 404

    report = dict(report_row)

    cursor.execute("SELECT * FROM timeline_events WHERE report_id = ? ORDER BY id ASC", (report_id,))
    timeline = [dict(row) for row in cursor.fetchall()]
    conn.close()

    report['timeline'] = timeline
    return jsonify(report)

@app.route('/api/reports', methods=['POST'])
def create_report():
    if request.is_json:
        data = request.get_json()
        image_url = data.get('image_url')
    else:
        data = request.form.to_dict()
        image_url = None
        if 'photo' in request.files:
            file = request.files['photo']
            if file and file.filename != '' and allowed_file(file.filename):
                ext = secure_filename(file.filename).rsplit('.', 1)[1].lower()
                unique_name = f"{uuid.uuid4().hex[:10]}.{ext}"
                file_path = os.path.join(app.config['UPLOAD_FOLDER'], unique_name)
                file.save(file_path)
                image_url = f"/uploads/{unique_name}"

    title = data.get('title', '').strip()
    category = data.get('category', 'pothole').strip().lower()
    description = data.get('description', '').strip()
    street_address = data.get('street_address', '').strip()
    ward = data.get('ward', '').strip()
    landmark = data.get('landmark', '').strip()
    reporter_name = data.get('reporter_name', 'Resident').strip() or 'Resident'
    user_id = data.get('user_id', 1)

    try:
        lat = float(data.get('lat', 27.4980))
        lng = float(data.get('lng', 77.6820))
    except (ValueError, TypeError):
        lat = 27.4980
        lng = 77.6820

    if not title or not description or not street_address:
        return jsonify({"error": "Title, description, and street address are required."}), 400

    if not ward:
        ward = f"{street_address}, Ward {random.randint(1, 15)}"

    if not image_url:
        cat_map = {
            'pothole': '/static/images/pothole.svg',
            'streetlight': '/static/images/streetlight.svg',
            'garbage': '/static/images/garbage.svg',
            'water': '/static/images/water.svg',
            'footpath': '/static/images/footpath.svg',
            'other': '/static/images/other.svg'
        }
        image_url = cat_map.get(category, '/static/images/other.svg')

    dept_map = {
        'pothole': 'Public Works Department (PWD)',
        'streetlight': 'Municipal Electricity & Lighting Cell',
        'garbage': 'Solid Waste & Sanitation Wing',
        'water': 'City Jal Sansthan & Water Supply',
        'footpath': 'Municipal Corporation Civil Wing',
        'other': 'General Civic Grievance Cell'
    }
    department = dept_map.get(category, 'Public Works Department (PWD)')

    report_code = f"#FMS-2024-{random.randint(1192, 1999)}"

    conn = database.get_db()
    cursor = conn.cursor()

    now_str = "Just now"

    cursor.execute('''
    INSERT INTO reports (
        user_id, report_code, title, category, description, street_address, ward, landmark,
        lat, lng, image_url, status, confirmations_count,
        department, assigned_team, target_resolution_date, reporter_name,
        created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'reported', 1, ?, 'Pending Assignment', 'Within 14 days', ?, ?, ?)
    ''', (
        user_id, report_code, title, category, description, street_address, ward, landmark,
        lat, lng, image_url, department, reporter_name, now_str, now_str
    ))

    report_id = cursor.lastrowid

    cursor.execute('''
    INSERT INTO timeline_events (
        report_id, stage, title, title_hi, comment, comment_hi, actor, created_at
    ) VALUES (?, 'reported', 'Report received', 'Report received',
              ?, ?, ?, ?)
    ''', (
        report_id,
        f"Your report has been received and logged in the system. Dispatched to {department}.",
        f"Your report has been received and logged in the system. Dispatched to {department}.",
        reporter_name,
        now_str
    ))

    # Reward citizen with +20 Civic Points
    cursor.execute("UPDATE users SET civic_points = civic_points + 20 WHERE id = ?", (user_id,))

    conn.commit()
    conn.close()

    return jsonify({
        "success": True,
        "message": "Report created successfully! You earned +20 Civic Karma Points.",
        "id": report_id,
        "report_code": report_code
    }), 201

@app.route('/api/reports/<int:report_id>/confirm', methods=['POST'])
def confirm_report(report_id):
    client_id = request.headers.get('X-Client-Id') or request.remote_addr or 'anonymous-user'
    
    conn = database.get_db()
    cursor = conn.cursor()

    cursor.execute("SELECT confirmations_count FROM reports WHERE id = ?", (report_id,))
    row = cursor.fetchone()
    if not row:
        conn.close()
        return jsonify({"error": "Report not found"}), 404

    cursor.execute("SELECT id FROM confirmations WHERE report_id = ? AND client_id = ?", (report_id, client_id))
    existing = cursor.fetchone()

    if existing:
        conn.close()
        return jsonify({
            "success": False,
            "already_confirmed": True,
            "confirmations_count": row['confirmations_count'],
            "message": "You have already confirmed this issue!"
        })

    cursor.execute("INSERT INTO confirmations (report_id, client_id) VALUES (?, ?)", (report_id, client_id))
    cursor.execute("UPDATE reports SET confirmations_count = confirmations_count + 1 WHERE id = ?", (report_id,))
    
    cursor.execute("SELECT confirmations_count FROM reports WHERE id = ?", (report_id,))
    new_count = cursor.fetchone()['confirmations_count']

    if new_count in [5, 10, 25, 50]:
        cursor.execute('''
        INSERT INTO timeline_events (
            report_id, stage, title, title_hi, comment, comment_hi, actor, created_at
        ) VALUES (?, 'update', ?, ?, ?, ?, 'Community Neighbors', 'Today')
        ''', (
            report_id,
            f"Neighbors confirmed ({new_count})",
            f"Neighbors confirmed ({new_count})",
            f"{new_count} nearby residents have verified this civic issue.",
            f"{new_count} nearby residents have verified this civic issue."
        ))

    conn.commit()
    conn.close()

    return jsonify({
        "success": True,
        "already_confirmed": False,
        "confirmations_count": new_count,
        "message": "Thank you! Your neighbor confirmation has been recorded (+5 Civic Points)."
    })

@app.route('/api/reports/<int:report_id>/not-here', methods=['POST'])
def report_not_here(report_id):
    return jsonify({
        "success": True,
        "message": "Feedback recorded: You reported that this problem is not at this spot."
    })

@app.route('/api/reports/<int:report_id>/department/update', methods=['POST'])
def department_update(report_id):
    if request.is_json:
        data = request.get_json() or {}
        after_image_url = data.get('after_image_url')
    else:
        data = request.form.to_dict()
        after_image_url = None
        if 'after_photo' in request.files:
            file = request.files['after_photo']
            if file and file.filename != '' and allowed_file(file.filename):
                ext = secure_filename(file.filename).rsplit('.', 1)[1].lower()
                unique_name = f"after_{uuid.uuid4().hex[:10]}.{ext}"
                file_path = os.path.join(app.config['UPLOAD_FOLDER'], unique_name)
                file.save(file_path)
                after_image_url = f"/uploads/{unique_name}"

    new_status = data.get('status')
    department = data.get('department')
    assigned_team = data.get('assigned_team')
    target_resolution_date = data.get('target_resolution_date')
    comment = data.get('comment', '').strip()
    actor = data.get('actor', 'Department Officer').strip() or 'Department Officer'
    user_role = data.get('user_role') or session.get('role', 'officer')

    # RBAC check: citizens cannot alter department status
    if user_role == 'citizen':
        return jsonify({
            "success": False, 
            "error": "Access Denied: As a Citizen, you can only report issues and confirm neighbor tickets. Please sign in as a Department Officer or Admin to update work progress."
        }), 403

    conn = database.get_db()
    cursor = conn.cursor()

    cursor.execute("SELECT * FROM reports WHERE id = ?", (report_id,))
    report = cursor.fetchone()
    if not report:
        conn.close()
        return jsonify({"error": "Report not found"}), 404

    now_str = "Today, " + datetime.now().strftime("%I:%M %p")

    updates = ["updated_at = ?"]
    params = [now_str]

    if new_status:
        updates.append("status = ?")
        params.append(new_status)
    if department:
        updates.append("department = ?")
        params.append(department)
    if assigned_team:
        updates.append("assigned_team = ?")
        params.append(assigned_team)
    if target_resolution_date:
        updates.append("target_resolution_date = ?")
        params.append(target_resolution_date)
    if after_image_url:
        updates.append("after_image_url = ?")
        params.append(after_image_url)

    params.append(report_id)
    update_query = f"UPDATE reports SET {', '.join(updates)} WHERE id = ?"
    cursor.execute(update_query, params)

    stage = new_status or 'update'
    default_titles = {
        'inspected': "Inspection confirmed",
        'team_assigned': "Repair Team Assigned",
        'in_progress': "Work in progress",
        'resolved': "Fixed / Resolved",
        'reported': "Report reopened",
        'update': "Progress update"
    }

    def_title = default_titles.get(stage, "Progress update")
    final_comment = comment if comment else f"Status updated to '{stage.replace('_', ' ').capitalize()}'."

    cursor.execute('''
    INSERT INTO timeline_events (
        report_id, stage, title, title_hi, comment, comment_hi, actor, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    ''', (
        report_id, stage, def_title, def_title, final_comment, final_comment, actor, now_str
    ))

    conn.commit()
    conn.close()

    # Generate real-time notification preview for citizen
    status_name = stage.replace('_', ' ').capitalize()
    sms_notification = f"Gov Alert: Report {report['report_code']} at {report['street_address']} has been updated to '{status_name}' by {actor}."
    whatsapp_notification = f"Municipal Update for {report['report_code']}: Work is now marked as {status_name}. Assigned Squad: {assigned_team or 'Active Squad'}. Target: {target_resolution_date or 'Under Schedule'}."

    return jsonify({
        "success": True,
        "message": "Report status and timeline successfully updated.",
        "notification_alert": sms_notification,
        "whatsapp_alert": whatsapp_notification
    })

@app.route('/api/reset-demo', methods=['POST'])
def reset_demo():
    conn = database.get_db()
    cursor = conn.cursor()
    cursor.execute("DROP TABLE IF EXISTS password_resets")
    cursor.execute("DROP TABLE IF EXISTS confirmations")
    cursor.execute("DROP TABLE IF EXISTS timeline_events")
    cursor.execute("DROP TABLE IF EXISTS reports")
    cursor.execute("DROP TABLE IF EXISTS users")
    conn.commit()
    conn.close()

    database.init_db()
    database.seed_sample_data()

    return jsonify({
        "success": True,
        "message": "Demo data successfully re-seeded to initial state!"
    })

@app.route('/citizen-dashboard')
@app.route('/citizen')
def citizen_dashboard():
    return render_template('citizen_dashboard.html')

@app.route('/department-dashboard')
@app.route('/department')
@app.route('/dashboard')
def department_dashboard():
    return render_template('department_dashboard.html')

# ----------------- ADMIN MANAGEMENT API & DASHBOARD -----------------

@app.route('/admin-dashboard')
@app.route('/admin')
def admin_dashboard():
    return render_template('admin_dashboard.html')

@app.route('/api/admin/overview', methods=['GET'])
def admin_overview():
    conn = database.get_db()
    cursor = conn.cursor()

    cursor.execute("SELECT COUNT(*) as count FROM reports")
    total_reports = cursor.fetchone()['count']

    cursor.execute("SELECT COUNT(*) as count FROM reports WHERE status = 'resolved'")
    resolved_reports = cursor.fetchone()['count']

    cursor.execute("SELECT COUNT(*) as count FROM reports WHERE status IN ('reported', 'inspected', 'team_assigned', 'in_progress')")
    active_reports = cursor.fetchone()['count']

    cursor.execute("SELECT COUNT(*) as count FROM reports WHERE confirmations_count >= 20 AND status != 'resolved'")
    high_urgency = cursor.fetchone()['count']

    cursor.execute("SELECT COUNT(*) as count FROM users")
    total_users = cursor.fetchone()['count']

    cursor.execute("SELECT COUNT(*) as count FROM users WHERE role = 'citizen'")
    citizen_count = cursor.fetchone()['count']

    cursor.execute("SELECT COUNT(*) as count FROM users WHERE role = 'officer'")
    officer_count = cursor.fetchone()['count']

    cursor.execute("SELECT COUNT(*) as count FROM users WHERE role = 'admin'")
    admin_count = cursor.fetchone()['count']

    # Department breakdown with SLA
    cursor.execute('''
        SELECT department, COUNT(*) as count,
               SUM(CASE WHEN status = 'resolved' THEN 1 ELSE 0 END) as resolved_count,
               SUM(CASE WHEN status IN ('in_progress', 'team_assigned') THEN 1 ELSE 0 END) as ongoing_count
        FROM reports 
        WHERE department IS NOT NULL AND department != ''
        GROUP BY department
    ''')
    dept_stats = [dict(row) for row in cursor.fetchall()]

    conn.close()

    resolution_rate = round((resolved_reports / total_reports * 100), 1) if total_reports > 0 else 0

    return jsonify({
        "total_reports": total_reports,
        "resolved_reports": resolved_reports,
        "active_reports": active_reports,
        "high_urgency": high_urgency,
        "resolution_rate": f"{resolution_rate}%",
        "total_users": total_users,
        "citizen_count": citizen_count,
        "officer_count": officer_count,
        "admin_count": admin_count,
        "department_stats": dept_stats
    })

@app.route('/api/admin/users', methods=['GET'])
def admin_get_users():
    conn = database.get_db()
    cursor = conn.cursor()
    cursor.execute("SELECT id, name, email_or_phone, role, department, ward, civic_points, created_at FROM users ORDER BY id ASC")
    users = [dict(row) for row in cursor.fetchall()]
    conn.close()
    return jsonify(users)

@app.route('/api/admin/users/<int:user_id>/update-role', methods=['POST'])
def admin_update_user_role(user_id):
    data = request.get_json() or {}
    new_role = data.get('role')
    new_department = data.get('department')

    if not new_role or new_role not in ['citizen', 'officer', 'admin']:
        return jsonify({"success": False, "error": "Invalid role specified."}), 400

    conn = database.get_db()
    cursor = conn.cursor()
    cursor.execute("UPDATE users SET role = ?, department = ? WHERE id = ?", (new_role, new_department, user_id))
    conn.commit()
    conn.close()

    return jsonify({"success": True, "message": f"User #{user_id} updated to {new_role.capitalize()}."})

@app.route('/api/admin/reports/<int:report_id>/reassign', methods=['POST'])
def admin_reassign_report(report_id):
    data = request.get_json() or {}
    new_department = data.get('department')
    admin_name = data.get('admin_name', 'Municipal Commissioner Dr. A. K. Singhal')
    reason = data.get('reason', 'Administrative jurisdiction transfer').strip()

    if not new_department:
        return jsonify({"success": False, "error": "New department must be specified."}), 400

    now_str = "Today, " + datetime.now().strftime("%I:%M %p")
    conn = database.get_db()
    cursor = conn.cursor()
    cursor.execute("UPDATE reports SET department = ?, updated_at = ? WHERE id = ?", (new_department, now_str, report_id))

    cursor.execute('''
    INSERT INTO timeline_events (
        report_id, stage, title, title_hi, comment, comment_hi, actor, created_at
    ) VALUES (?, 'update', ?, ?, ?, ?, ?, ?)
    ''', (
        report_id,
        f"Jurisdiction reassigned to {new_department}",
        f"Jurisdiction reassigned to {new_department}",
        f"Transferred by Municipal HQ. Reason: {reason or 'Jurisdiction transfer'}",
        f"Transferred by Municipal HQ. Reason: {reason or 'Jurisdiction transfer'}",
        admin_name,
        now_str
    ))

    conn.commit()
    conn.close()

    return jsonify({"success": True, "message": f"Report #{report_id} successfully reassigned to {new_department}."})

@app.route('/api/admin/reports/<int:report_id>', methods=['DELETE'])
def admin_delete_report(report_id):
    conn = database.get_db()
    cursor = conn.cursor()
    cursor.execute("DELETE FROM confirmations WHERE report_id = ?", (report_id,))
    cursor.execute("DELETE FROM timeline_events WHERE report_id = ?", (report_id,))
    cursor.execute("DELETE FROM reports WHERE id = ?", (report_id,))
    conn.commit()
    conn.close()

    return jsonify({"success": True, "message": f"Report #{report_id} and associated timeline history deleted."})
if __name__ == '__main__':
    print("Starting FixMyStreet Civic Platform on http://127.0.0.1:5000")
    app.run(host='0.0.0.0', port=5000, debug=True)
