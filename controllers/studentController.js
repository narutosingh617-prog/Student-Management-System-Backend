const db = require('../database/connection');
const { getClientIp } = require('../middleware/auth');

// Submit Attendance
const submitAttendance = async (req, res) => {
  try {
    const { subjectId, attendanceDate, status } = req.body;

    if (!subjectId || !attendanceDate || !status) {
      return res.status(400).json({
        success: false,
        message: 'Subject ID, attendance date, and status are required'
      });
    }

    if (!['PRESENT', 'ABSENT'].includes(status)) {
      return res.status(400).json({
        success: false,
        message: 'Status must be PRESENT or ABSENT'
      });
    }

    // Get student ID
    const [students] = await db.execute(
      'SELECT id FROM students WHERE user_id = ?',
      [req.user.id]
    );

    if (students.length === 0) {
      return res.status(404).json({
        success: false,
        message: 'Student not found'
      });
    }

    const studentId = students[0].id;

    // Verify student is enrolled in this subject
    const [enrollments] = await db.execute(
      `SELECT se.*, s.semester_id 
       FROM student_enrollments se
       JOIN subjects s ON se.subject_id = s.id
       WHERE se.student_id = ? AND se.subject_id = ? AND se.status = ?`,
      [studentId, subjectId, 'ACTIVE']
    );

    if (enrollments.length === 0) {
      return res.status(403).json({
        success: false,
        message: 'You are not enrolled in this subject'
      });
    }

    const enrollment = enrollments[0];

    // Check if attendance already exists for this date
    const [existingAttendance] = await db.execute(
      'SELECT id FROM attendance WHERE student_id = ? AND subject_id = ? AND attendance_date = ?',
      [studentId, subjectId, attendanceDate]
    );

    if (existingAttendance.length > 0) {
      return res.status(400).json({
        success: false,
        message: 'Attendance already submitted for this date'
      });
    }

    // Submit attendance
    await db.execute(
      `INSERT INTO attendance 
       (student_id, subject_id, semester_id, attendance_date, status, submission_status, submitted_by, ip_address)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        studentId,
        subjectId,
        enrollment.semester_id,
        attendanceDate,
        status,
        'PENDING',
        req.user.id,
        getClientIp(req)
      ]
    );

    res.status(201).json({
      success: true,
      message: 'Attendance submitted successfully. Pending approval.'
    });
  } catch (error) {
    console.error('Submit attendance error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to submit attendance'
    });
  }
};

// Get own attendance
const getMyAttendance = async (req, res) => {
  try {
    const { subjectId, semesterId } = req.query;

    // Get student ID
    const [students] = await db.execute(
      'SELECT id FROM students WHERE user_id = ?',
      [req.user.id]
    );

    if (students.length === 0) {
      return res.status(404).json({
        success: false,
        message: 'Student not found'
      });
    }

    const studentId = students[0].id;

    // Build query
    let query = `
      SELECT a.*, sub.subject_name, sub.subject_code, sub.credits,
             sem.semester_number, sem.name as semester_name
      FROM attendance a
      JOIN subjects sub ON a.subject_id = sub.id
      JOIN semesters sem ON a.semester_id = sem.id
      WHERE a.student_id = ?
    `;

    const params = [studentId];

    if (subjectId) {
      query += ' AND a.subject_id = ?';
      params.push(subjectId);
    }

    if (semesterId) {
      query += ' AND a.semester_id = ?';
      params.push(semesterId);
    }

    query += ' ORDER BY a.attendance_date DESC, sub.subject_name ASC';

    const [attendance] = await db.execute(query, params);

    res.json({
      success: true,
      attendance
    });
  } catch (error) {
    console.error('Get attendance error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to fetch attendance'
    });
  }
};

// Get own marks
const getMyMarks = async (req, res) => {
  try {
    const { subjectId, semesterId } = req.query;

    // Get student ID
    const [students] = await db.execute(
      'SELECT id FROM students WHERE user_id = ?',
      [req.user.id]
    );

    if (students.length === 0) {
      return res.status(404).json({
        success: false,
        message: 'Student not found'
      });
    }

    const studentId = students[0].id;

    // Build query
    let query = `
      SELECT m.*, sub.subject_name, sub.subject_code, sub.credits,
             sem.semester_number, sem.name as semester_name
      FROM marks m
      JOIN subjects sub ON m.subject_id = sub.id
      JOIN semesters sem ON m.semester_id = sem.id
      WHERE m.student_id = ? AND m.status = ?
    `;

    const params = [studentId, 'PUBLISHED'];

    if (subjectId) {
      query += ' AND m.subject_id = ?';
      params.push(subjectId);
    }

    if (semesterId) {
      query += ' AND m.semester_id = ?';
      params.push(semesterId);
    }

    query += ' ORDER BY sem.semester_number ASC, sub.subject_name ASC';

    const [marks] = await db.execute(query, params);

    res.json({
      success: true,
      marks
    });
  } catch (error) {
    console.error('Get marks error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to fetch marks'
    });
  }
};

// Get own GPA/CGPA
const getMyGPACGPA = async (req, res) => {
  try {
    // Get student ID
    const [students] = await db.execute(
      'SELECT id, current_semester FROM students WHERE user_id = ?',
      [req.user.id]
    );

    if (students.length === 0) {
      return res.status(404).json({
        success: false,
        message: 'Student not found'
      });
    }

    const studentId = students[0].id;
    const currentSemester = students[0].current_semester;

    // Get all GPA/CGPA records
    const [gpaRecords] = await db.execute(
      `SELECT g.*, s.semester_number, s.name as semester_name
       FROM gpa_cgpa g
       JOIN semesters s ON g.semester_id = s.id
       WHERE g.student_id = ?
       ORDER BY s.semester_number ASC`,
      [studentId]
    );

    // Get latest CGPA
    let latestCGPA = null;
    if (gpaRecords.length > 0) {
      latestCGPA = gpaRecords[gpaRecords.length - 1].cumulative_cgpa;
    }

    res.json({
      success: true,
      currentSemester,
      latestCGPA,
      semesterRecords: gpaRecords
    });
  } catch (error) {
    console.error('Get GPA/CGPA error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to fetch GPA/CGPA'
    });
  }
};

// Get own fees
const getMyFees = async (req, res) => {
  try {
    const { semesterId, academicYear } = req.query;

    // Get student ID
    const [students] = await db.execute(
      'SELECT id FROM students WHERE user_id = ?',
      [req.user.id]
    );

    if (students.length === 0) {
      return res.status(404).json({
        success: false,
        message: 'Student not found'
      });
    }

    const studentId = students[0].id;

    // Build query
    let query = `
      SELECT f.*, s.semester_number, s.name as semester_name
      FROM fees f
      JOIN semesters s ON f.semester_id = s.id
      WHERE f.student_id = ?
    `;

    const params = [studentId];

    if (semesterId) {
      query += ' AND f.semester_id = ?';
      params.push(semesterId);
    }

    if (academicYear) {
      query += ' AND f.academic_year = ?';
      params.push(academicYear);
    }

    query += ' ORDER BY f.academic_year DESC, s.semester_number ASC';

    const [fees] = await db.execute(query, params);

    res.json({
      success: true,
      fees
    });
  } catch (error) {
    console.error('Get fees error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to fetch fees'
    });
  }
};

// Get enrolled subjects
const getMySubjects = async (req, res) => {
  try {
    // Get student ID
    const [students] = await db.execute(
      'SELECT id FROM students WHERE user_id = ?',
      [req.user.id]
    );

    if (students.length === 0) {
      return res.status(404).json({
        success: false,
        message: 'Student not found'
      });
    }

    const studentId = students[0].id;

    // Get enrolled subjects
    const [subjects] = await db.execute(
      `SELECT se.*, sub.subject_code, sub.subject_name, sub.credits,
              sem.semester_number, sem.name as semester_name
       FROM student_enrollments se
       JOIN subjects sub ON se.subject_id = sub.id
       JOIN semesters sem ON se.semester_id = sem.id
       WHERE se.student_id = ? AND se.status = ?
       ORDER BY sem.semester_number ASC, sub.subject_name ASC`,
      [studentId, 'ACTIVE']
    );

    res.json({
      success: true,
      subjects
    });
  } catch (error) {
    console.error('Get subjects error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to fetch subjects'
    });
  }
};

module.exports = {
  submitAttendance,
  getMyAttendance,
  getMyMarks,
  getMyGPACGPA,
  getMyFees,
  getMySubjects
};
