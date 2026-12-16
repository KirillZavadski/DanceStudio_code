from fastapi import FastAPI, HTTPException, Depends
from pydantic import BaseModel
from datetime import date, timedelta
from typing import Optional
import mysql.connector
import re
import os
from fastapi.staticfiles import StaticFiles

app = FastAPI(title="Dance Studio API")

db_config = {
    "host": os.getenv("DB_HOST", "localhost"),
    "port": int(os.getenv("DB_PORT", "3306")),
    "user": os.getenv("DB_USER", "root"),
    "password": os.getenv("DB_PASSWORD", ""),
    "database": os.getenv("DB_NAME", "dance_studio"),
}

def get_db():
    conn = mysql.connector.connect(**db_config)
    try:
        yield conn
    finally:
        conn.close()

# --- МОДЕЛИ ---
class UserLogin(BaseModel):
    login: str
    password: str

class GroupCreate(BaseModel):
    name: str
    teacher_name: str 
    age_group: str    

class StudentCreate(BaseModel):
    full_name: str
    age: str
    group_id: int

class AttendanceMark(BaseModel):
    student_id: int
    date_str: str
    status: Optional[str] = None 

class ScheduleCreate(BaseModel):
    group_id: int
    date_str: str 
    time_start: str
    room: str
    note: str
    repeat_type: str 
    weekday: Optional[int] = None 

class MediaLinkCreate(BaseModel):
    group_id: int
    title: str
    url: str

# --- АВТОРИЗАЦИЯ ---
@app.post("/login")
def login(user_data: UserLogin, db=Depends(get_db)):
    cursor = db.cursor(dictionary=True)
    cursor.execute("SELECT id, full_name, role FROM users WHERE login = %s AND password = %s", 
                   (user_data.login, user_data.password))
    user = cursor.fetchone()
    if not user:
        raise HTTPException(status_code=401, detail="Неверный логин или пароль")
    return {"message": "Успешный вход", "user": user}

# --- ГРУППЫ ---
@app.get("/groups")
def get_all_groups(db=Depends(get_db)):
    cursor = db.cursor(dictionary=True)
    cursor.execute("SELECT * FROM 'groups'")
    return {"groups": cursor.fetchall()}

@app.get("/groups/teacher/{teacher_id}")
def get_teacher_groups(teacher_id: int, db=Depends(get_db)):
    cursor = db.cursor(dictionary=True)
    cursor.execute("SELECT * FROM 'groups' WHERE teacher_id = %s", (teacher_id,))
    return {"groups": cursor.fetchall()}

@app.get("/groups/student/{user_id}")
def get_student_group(user_id: int, db=Depends(get_db)):
    cursor = db.cursor(dictionary=True)
    cursor.execute("SELECT g.* FROM 'groups' g JOIN students s ON g.id = s.group_id WHERE s.user_id = %s LIMIT 1", (user_id,))
    group = cursor.fetchone()
    return {"group": group}

@app.post("/groups")
def create_group(group: GroupCreate, db=Depends(get_db)):
    cursor = db.cursor(dictionary=True)
    try:
        cursor.execute("SELECT id FROM users WHERE full_name = %s AND role = 'teacher'", (group.teacher_name,))
        teacher = cursor.fetchone()

        login_message = ""
        if not teacher:
            safe_login = "teacher_" + re.sub(r'[^a-zA-Zа-яА-ЯёЁ0-9]', '_', group.teacher_name.lower()).strip('_')
            cursor.execute("SELECT id FROM users WHERE login = %s", (safe_login,))
            if cursor.fetchone():
                safe_login = f"{safe_login}_{group.age_group}"
            cursor.execute("INSERT INTO users (full_name, login, password, role) VALUES (%s, %s, '123', 'teacher')",
                           (group.teacher_name, safe_login))
            db.commit()
            teacher_id = cursor.lastrowid
            login_message = f"\n\nНовый тренер создан!\nЛогин: {safe_login}\nПароль: 123"
        else:
            teacher_id = teacher['id']

        cursor.execute("INSERT INTO 'groups' (name, teacher_id, teacher_name, age_group) VALUES (%s, %s, %s, %s)", 
                       (group.name, teacher_id, group.teacher_name, group.age_group))
        db.commit()
        return {"message": f"Группа создана!{login_message}"}
    except Exception as e:
        db.rollback()
        raise HTTPException(status_code=500, detail=str(e))

@app.delete("/groups/{group_id}")
def delete_group(group_id: int, db=Depends(get_db)):
    cursor = db.cursor()
    cursor.execute("DELETE FROM 'groups' WHERE id = %s", (group_id,))
    db.commit()
    return {"message": "Группа удалена"}

# --- УЧЕНИКИ (С АВТОСОЗДАНИЕМ АККАУНТА) ---
@app.get("/students")
def get_students(db=Depends(get_db)):
    cursor = db.cursor(dictionary=True)
    cursor.execute("SELECT * FROM students")
    return {"students": cursor.fetchall()}

@app.post("/students")
def create_student(student: StudentCreate, db=Depends(get_db)):
    cursor = db.cursor(dictionary=True)
    try:
        safe_login = "student_" + re.sub(r'[^a-zA-Zа-яА-ЯёЁ0-9]', '_', student.full_name.lower()).strip('_')
        cursor.execute("SELECT id FROM users WHERE login = %s", (safe_login,))
        if cursor.fetchone():
            safe_login = f"{safe_login}_{student.age}"

        cursor.execute("INSERT INTO users (full_name, login, password, role) VALUES (%s, %s, '123', 'student')",
                       (student.full_name, safe_login))
        new_user_id = cursor.lastrowid
        
        cursor.execute("INSERT INTO students (full_name, age, group_id, user_id) VALUES (%s, %s, %s, %s)", 
                       (student.full_name, student.age, student.group_id, new_user_id))
        db.commit()
        
        return {"message": f"Ученик добавлен!\nЛогин: {safe_login}\nПароль: 123"}
    except Exception as e:
        db.rollback()
        raise HTTPException(status_code=500, detail=str(e))

@app.delete("/students/{student_id}")
def delete_student(student_id: int, db=Depends(get_db)):
    cursor = db.cursor(dictionary=True)
    cursor.execute("SELECT user_id FROM students WHERE id = %s", (student_id,))
    res = cursor.fetchone()
    if res and res['user_id']:
        cursor.execute("DELETE FROM users WHERE id = %s", (res['user_id'],))
    cursor.execute("DELETE FROM students WHERE id = %s", (student_id,))
    db.commit()
    return {"message": "Ученик удален"}

# --- ПОСЕЩАЕМОСТЬ ---
@app.post("/attendance/")
def mark_attendance(mark: AttendanceMark, db=Depends(get_db)):
    cursor = db.cursor()
    try:
        cursor.execute("SELECT id FROM attendance WHERE student_id = %s AND date = %s", (mark.student_id, mark.date_str))
        existing = cursor.fetchone()
        
        if existing:
            if mark.status is None:
                cursor.execute("DELETE FROM attendance WHERE id = %s", (existing[0],))
            else:
                cursor.execute("UPDATE attendance SET status = %s WHERE id = %s", (mark.status, existing[0]))
        else:
            if mark.status is not None:
                cursor.execute("INSERT INTO attendance (student_id, date, status) VALUES (%s, %s, %s)", (mark.student_id, mark.date_str, mark.status))
        db.commit()
        return {"message": "Отметка сохранена"}
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))

@app.get("/attendance/month/{group_id}")
def get_month_attendance(group_id: int, db=Depends(get_db)):
    cursor = db.cursor(dictionary=True)
    today = date.today()
    first_day = today.replace(day=1)
    cursor.execute("SELECT a.student_id, a.date, a.status FROM attendance a JOIN students s ON a.student_id = s.id WHERE s.group_id = %s AND a.date >= %s", (group_id, first_day))
    return {"attendance": cursor.fetchall()}

# --- РАСПИСАНИЕ ---
@app.post("/schedule/")
def create_schedule(schedule: ScheduleCreate, db=Depends(get_db)):
    cursor = db.cursor()
    try:
        start_date = date.fromisoformat(schedule.date_str)
        dates_to_insert = []

        if schedule.repeat_type == 'once':
            dates_to_insert.append(start_date)
        elif schedule.repeat_type in ['month', 'year']:
            end_date = start_date + timedelta(days=30 if schedule.repeat_type == 'month' else 365)
            current = start_date
            
            if schedule.weekday is not None:
                while current.weekday() != schedule.weekday:
                    current += timedelta(days=1)

            while current <= end_date:
                dates_to_insert.append(current)
                current += timedelta(days=7)

        for d in dates_to_insert:
            cursor.execute("INSERT INTO schedule (group_id, date, time_start, room, note) VALUES (%s, %s, %s, %s, %s)", 
                           (schedule.group_id, d, schedule.time_start, schedule.room, schedule.note))
        db.commit()
        return {"message": f"Добавлено тренировок: {len(dates_to_insert)}"}
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))

@app.delete("/schedule/{schedule_id}")
def delete_schedule(schedule_id: int, db=Depends(get_db)):
    cursor = db.cursor()
    cursor.execute("DELETE FROM schedule WHERE id = %s", (schedule_id,))
    db.commit()
    return {"message": "Тренировка удалена"}

@app.get("/schedule/month/{group_id}")
def get_month_schedule(group_id: int, db=Depends(get_db)):
    cursor = db.cursor(dictionary=True)
    today = date.today()
    first_day = today.replace(day=1)
    cursor.execute("SELECT * FROM schedule WHERE group_id = %s AND date >= %s ORDER BY date", (group_id, first_day))
    return {"schedule": cursor.fetchall()}

# --- ОТЧЕТ ---
@app.get("/report/{group_id}")
def get_report(group_id: int, db=Depends(get_db)):
    cursor = db.cursor(dictionary=True)
    cursor.execute("SELECT name, teacher_name FROM 'groups' WHERE id = %s", (group_id,))
    group_info = cursor.fetchone()
    today = date.today()
    cursor.execute("SELECT COUNT(*) as count FROM schedule WHERE group_id = %s AND date <= %s", (group_id, today))
    past_trainings = cursor.fetchone()['count']
    cursor.execute("SELECT id, full_name FROM students WHERE group_id = %s", (group_id,))
    students = cursor.fetchall()
    
    report_list = []
    for student in students:
        cursor.execute("""
            SELECT status, COUNT(*) as count 
            FROM attendance 
            WHERE student_id = %s AND status IN ('absent', 'sick')
            GROUP BY status
        """, (student['id'],))
        stats = cursor.fetchall()
        absent = sum(s['count'] for s in stats if s['status'] == 'absent')
        sick = sum(s['count'] for s in stats if s['status'] == 'sick')
        total_skips = absent + sick
        if total_skips > 0:
            report_list.append({
                "full_name": student['full_name'], "absent": absent, "sick": sick, "total_skips": total_skips
            })
    return {
        "group_name": group_info['name'] if group_info else "Неизвестно",
        "teacher_name": group_info['teacher_name'] if group_info else "Неизвестно",
        "past_trainings": past_trainings, "total_students": len(students), "skippers": report_list
    }

# --- ЛИЧНЫЙ ОТЧЕТ УЧЕНИКА ---
@app.get("/report/student/{user_id}")
def get_student_report(user_id: int, db=Depends(get_db)):
    cursor = db.cursor(dictionary=True)
    cursor.execute("SELECT id, full_name FROM students WHERE user_id = %s", (user_id,))
    student = cursor.fetchone()
    if not student:
        return {"error": "Ученик не найден"}
    
    cursor.execute("""
        SELECT status, COUNT(*) as count 
        FROM attendance 
        WHERE student_id = %s AND status IN ('absent', 'sick')
        GROUP BY status
    """, (student['id'],))
    stats = cursor.fetchall()
    absent = sum(s['count'] for s in stats if s['status'] == 'absent')
    sick = sum(s['count'] for s in stats if s['status'] == 'sick')
    
    return {
        "full_name": student['full_name'],
        "absent": absent,
        "sick": sick,
        "total_skips": absent + sick
    }

# --- МЕДИА ---
@app.post("/media/")
def add_media(media: MediaLinkCreate, db=Depends(get_db)):
    cursor = db.cursor()
    try:
        cursor.execute("INSERT INTO media_links (group_id, title, url) VALUES (%s, %s, %s)", 
                       (media.group_id, media.title, media.url))
        db.commit()
        return {"message": "Ссылка добавлена!"}
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))

@app.get("/media/{group_id}")
def get_media(group_id: int, db=Depends(get_db)):
    cursor = db.cursor(dictionary=True)
    cursor.execute("SELECT * FROM media_links WHERE group_id = %s", (group_id,))
    return {"media": cursor.fetchall()}

@app.delete("/media/{media_id}")
def delete_media(media_id: int, db=Depends(get_db)):
    cursor = db.cursor()
    cursor.execute("DELETE FROM media_links WHERE id = %s", (media_id,))
    db.commit()
    return {"message": "Ссылка удалена"}


if os.path.isdir("web_dist"):
    app.mount("/", StaticFiles(directory="web_dist", html=True), name="frontend")