const bcrypt = require('bcryptjs');
const db = require('../database/connection');
const { validatePassword } = require('../utils/passwordValidator');
const { getGradeAndPoint, updateGPACGPA } = require('../utils/gpaCalculator');

// Get assigned subjects for teacher
const getAssignedSubjects = async (req, res) => {
  try {
    const teacherId = req.user.id; // This should be teacher's user_id

    // First get teacher record
    const [teachers] = await db.execute(
      'SELECT id FROM teachers WHERE user_id = ?',
      [teacherId]
    );

    if (teachers.length === 0) {
      return res.status(404).json({
        success: false,
        message: 'Teacher not found'
      });
    }

    const actualTeacherId = teachers[0].id;

    // Get assigned subjects
    const [subjects] = await db.execute(
      `SELECT s.*, sem.semester_number, sem.name as semester_name 
       FROM teacher_subjects ts 
       JOIN subjects s ON ts.subject_id = s.id 
       JOIN semesters sem ON s.semester_id = sem.id
       WHERE ts.teacher_id = ? AND s.status = 'ACTIVE'
       ORDER BY sem.semester_number ASC, s.subject_name ASC`,
      [actualTeacherId]
    );

    res.json({
      success: true,
      subjects
    });
  } catch (error) {
    console.error('Get assigned subjects error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to fetch assigned subjects'
    });
  }
};

// Create student (limited to assigned subjects)
const createStudent = async (req, res) => {
  try {
    const { email, phone, password, name, studentId, program, currentSemester, subjectId } = req.body;

    if (!email || !phone || !password || !name || !studentId || !program || !subjectId) {
      return res.status(400).json({
        success: false,
        message: 'Email, phone, password, name, student ID, program, and subject ID are required'
      });
    }

    // Validate password
    const validation = validatePassword(password);
    if (!validation.isValid) {
      return res.status(400).json({
        success: false,
        message: 'Password validation failed',
        errors: validation.errors
      });
    }

    // Verify teacher has access to this subject
    const [teachers] = await db.execute(
      'SELECT id FROM teachers WHERE user_id = ?',
      [req.user.id]
    );

    if (teachers.length === 0) {
      return res.status(404).json({
        success: false,
        message: 'Teacher not found'
      });
    }

    const actualTeacherId = teachers[0].id;

    const [assignments] = await db.execute(
      'SELECT subject_id FROM teacher_subjects WHERE teacher_id = ? AND subject_id = ?',
      [actualTeacherId, subjectId]
    );

    if (assignments.length === 0) {
      return res.status(403).json({
        success: false,
        message: 'You do not have access to this subject'
      });
    }

    // Check if email or phone already exists
    const [existingUsers] = await db.execute(
      'SELECT id FROM users WHERE email = ? OR phone = ?',
      [email, phone]
    );

    if (existingUsers.length > 0) {
      return res.status(400).json({
        success: false,
        message: 'Email or phone already exists'
      });
    }

    // Check if student ID already exists
    const [existingStudents] = await db.execute(
      'SELECT id FROM students WHERE student_id = ?',
      [studentId]
    );

    let userId;
    let actualStudentId;

    if (existingStudents.length > 0) {
      // Student exists, just enroll them
      actualStudentId = existingStudents[0].id;
      const [students] = await db.execute(
        'SELECT user_id FROM students WHERE id = ?',
        [actualStudentId]
      );
      userId = students[0].user_id;
    } else {
      // Create new student
      const hashedPassword = await bcrypt.hash(password, 10);

      const [userResult] = await db.execute(
        'INSERT INTO users (email, phone, password, role, status, must_change_password) VALUES (?, ?, ?, ?, ?, ?)',
        [email, phone, hashedPassword, 'student', 'ACTIVE', true]
      );

      userId = userResult.insertId;

      await db.execute(
        'INSERT INTO students (user_id, student_id, name, program, current_semester) VALUES (?, ?, ?, ?, ?)',
        [userId, studentId, name, program, currentSemester || 1]
      );

      const [newStudents] = await db.execute(
        'SELECT id FROM students WHERE user_id = ?',
        [userId]
      );
      actualStudentId = newStudents[0].id;

      await db.execute(
        'INSERT INTO password_history (user_id, password_hash) VALUES (?, ?)',
        [userId, hashedPassword]
      );
    }

    // Get subject's semester_id
    const [subjects] = await db.execute(
      'SELECT semester_id FROM subjects WHERE id = ?',
      [subjectId]
    );

    if (subjects.length === 0) {
      return res.status(404).json({
        success: false,
        message: 'Subject not found'
      });
    }

    const semesterId = subjects[0].semester_id;

    // Enroll student in subject
    const [existingEnrollments] = await db.execute(
      'SELECT id FROM student_enrollments WHERE student_id = ? AND subject_id = ? AND semester_id = ?',
      [actualStudentId, subjectId, semesterId]
    );

    if (existingEnrollments.length > 0) {
      return res.status(400).json({
        success: false,
        message: 'Student already enrolled in this subject'
      });
    }

    await db.execute(
      'INSERT INTO student_enrollments (student_id, subject_id, semester_id, enrolled_by, status) VALUES (?, ?, ?, ?, ?)',
      [actualStudentId, subjectId, semesterId, req.user.id, 'ACTIVE']
    );

    res.status(201).json({
      success: true,
      message: 'Student created and enrolled successfully'
    });
  } catch (error) {
    console.error('Create student error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to create student'
    });
  }
};

// Get enrolled students for a subject
const getEnrolledStudents = async (req, res) => {
  try {
    const { subjectId } = req.params;

    // Verify teacher has access to this subject
    const [teachers] = await db.execute(
      'SELECT id FROM teachers WHERE user_id = ?',
      [req.user.id]
    );

    if (teachers.length === 0) {
      return res.status(404).json({
        success: false,
        message: 'Teacher not found'
      });
    }

    const actualTeacherId = teachers[0].id;

    const [assignments] = await db.execute(
      'SELECT subject_id FROM teacher_subjects WHERE teacher_id = ? AND subject_id = ?',
      [actualTeacherId, subjectId]
    );

    if (assignments.length === 0) {
      return res.status(403).json({
        success: false,
        message: 'You do not have access to this subject'
      });
    }

    // Get enrolled students
    const [students] = await db.execute(
      `SELECT s.*, se.id as enrollment_id, se.enrolled_at, se.status as enrollment_status,
              u.email, u.phone
       FROM students s
       JOIN student_enrollments se ON s.id = se.student_id
       JOIN users u ON s.user_id = u.id
       WHERE se.subject_id = ? AND se.status = 'ACTIVE'
       ORDER BY s.student_id ASC`,
      [subjectId]
    );

    res.json({
      success: true,
      students
    });
  } catch (error) {
    console.error('Get enrolled students error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to fetch enrolled students'
    });
  }
};

// Delete student enrollment (soft delete)
const deleteStudentEnrollment = async (req, res) => {
  try {
    const { enrollmentId } = req.params;
    const { reason } = req.body;

    // Get enrollment and verify teacher has access
    const [enrollments] = await db.execute(
      `SELECT se.*, ts.teacher_id 
       FROM student_enrollments se
       JOIN teacher_subjects ts ON se.subject_id = ts.subject_id
       JOIN teachers t ON ts.teacher_id = t.id
       WHERE se.id = ? AND t.user_id = ?`,
      [enrollmentId, req.user.id]
    );

    if (enrollments.length === 0) {
      return res.status(403).json({
        success: false,
        message: 'Enrollment not found or you do not have access'
      });
    }

    const enrollment = enrollments[0];

    // Check if student has any approved attendance or marks
    const [attendance] = await db.execute(
      'SELECT id FROM attendance WHERE student_id = ? AND subject_id = ? AND submission_status = ?',
      [enrollment.student_id, enrollment.subject_id, 'APPROVED']
    );

    const [marks] = await db.execute(
      'SELECT id FROM marks WHERE student_id = ? AND subject_id = ? AND status = ?',
      [enrollment.student_id, enrollment.subject_id, 'PUBLISHED']
    );

    if (attendance.length > 0 || marks.length > 0) {
      return res.status(400).json({
        success: false,
        message: 'Cannot delete enrollment. Student has approved attendance or published marks'
      });
    }

    // Soft delete enrollment
    await db.execute(
      'UPDATE student_enrollments SET status = ?, deleted_at = CURRENT_TIMESTAMP WHERE id = ?',
      ['ARCHIVED', enrollmentId]
    );

    res.json({
      success: true,
      message: 'Student enrollment deleted successfully'
    });
  } catch (error) {
    console.error('Delete enrollment error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to delete enrollment'
    });
  }
};

// Approve/Reject Attendance
const updateAttendanceStatus = async (req, res) => {
  try {
    const { attendanceId } = req.params;
    const { status } = req.body; // 'APPROVED' or 'REJECTED'

    if (!status || !['APPROVED', 'REJECTED'].includes(status)) {
      return res.status(400).json({
        success: false,
        message: 'Status must be APPROVED or REJECTED'
      });
    }

    // Verify teacher has access to this attendance
    const [attendances] = await db.execute(
      `SELECT a.* 
       FROM attendance a
       JOIN teacher_subjects ts ON a.subject_id = ts.subject_id
       JOIN teachers t ON ts.teacher_id = t.id
       WHERE a.id = ? AND t.user_id = ?`,
      [attendanceId, req.user.id]
    );

    if (attendances.length === 0) {
      return res.status(403).json({
        success: false,
        message: 'Attendance not found or you do not have access'
      });
    }

    // Update attendance status
    if (status === 'APPROVED') {
      await db.execute(
        'UPDATE attendance SET submission_status = ?, approved_by = ?, approved_at = CURRENT_TIMESTAMP WHERE id = ?',
        [status, req.user.id, attendanceId]
      );
    } else {
      await db.execute(
        'UPDATE attendance SET submission_status = ? WHERE id = ?',
        [status, attendanceId]
      );
    }

    res.json({
      success: true,
      message: `Attendance ${status.toLowerCase()} successfully`
    });
  } catch (error) {
    console.error('Update attendance status error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to update attendance status'
    });
  }
};

// Get attendance for a subject
const getAttendance = async (req, res) => {
  try {
    const { subjectId } = req.params;
    const { date, studentId } = req.query;

    // Verify teacher has access to this subject
    const [teachers] = await db.execute(
      'SELECT id FROM teachers WHERE user_id = ?',
      [req.user.id]
    );

    if (teachers.length === 0) {
      return res.status(404).json({
        success: false,
        message: 'Teacher not found'
      });
    }

    const actualTeacherId = teachers[0].id;

    const [assignments] = await db.execute(
      'SELECT subject_id FROM teacher_subjects WHERE teacher_id = ? AND subject_id = ?',
      [actualTeacherId, subjectId]
    );

    if (assignments.length === 0) {
      return res.status(403).json({
        success: false,
        message: 'You do not have access to this subject'
      });
    }

    // Build query
    let query = `
      SELECT a.*, s.name as student_name, s.student_id as student_id_number,
             sub.subject_name, sub.subject_code
      FROM attendance a
      JOIN students s ON a.student_id = s.id
      JOIN subjects sub ON a.subject_id = sub.id
      WHERE a.subject_id = ?
    `;

    const params = [subjectId];

    if (date) {
      query += ' AND a.attendance_date = ?';
      params.push(date);
    }

    if (studentId) {
      query += ' AND a.student_id = ?';
      params.push(studentId);
    }

    query += ' ORDER BY a.attendance_date DESC, s.student_id ASC';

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

// Enter/Update Marks
const enterMarks = async (req, res) => {
  try {
    const { studentId, subjectId, semesterId, internalMarks, practicalMarks, finalExamMarks } = req.body;

    if (!studentId || !subjectId || !semesterId) {
      return res.status(400).json({
        success: false,
        message: 'Student ID, subject ID, and semester ID are required'
      });
    }

    // Verify teacher has access to this subject
    const [teachers] = await db.execute(
      'SELECT id FROM teachers WHERE user_id = ?',
      [req.user.id]
    );

    if (teachers.length === 0) {
      return res.status(404).json({
        success: false,
        message: 'Teacher not found'
      });
    }

    const actualTeacherId = teachers[0].id;

    const [assignments] = await db.execute(
      'SELECT subject_id FROM teacher_subjects WHERE teacher_id = ? AND subject_id = ?',
      [actualTeacherId, subjectId]
    );

    if (assignments.length === 0) {
      return res.status(403).json({
        success: false,
        message: 'You do not have access to this subject'
      });
    }

    // Validate marks ranges
    const internal = parseFloat(internalMarks) || 0;
    const practical = parseFloat(practicalMarks) || 0;
    const final = parseFloat(finalExamMarks) || 0;

    if (internal < 0 || internal > 30) {
      return res.status(400).json({
        success: false,
        message: 'Internal marks must be between 0 and 30'
      });
    }

    if (practical < 0 || practical > 20) {
      return res.status(400).json({
        success: false,
        message: 'Practical marks must be between 0 and 20'
      });
    }

    if (final < 0 || final > 50) {
      return res.status(400).json({
        success: false,
        message: 'Final exam marks must be between 0 and 50'
      });
    }

    const totalMarks = internal + practical + final;
    const { grade, point } = getGradeAndPoint(totalMarks);

    // Insert or update marks
    await db.execute(
      `INSERT INTO marks 
       (student_id, subject_id, semester_id, internal_marks, practical_marks, final_exam_marks, grade, grade_point, entered_by, status)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON DUPLICATE KEY UPDATE
       internal_marks = VALUES(internal_marks),
       practical_marks = VALUES(practical_marks),
       final_exam_marks = VALUES(final_exam_marks),
       grade = VALUES(grade),
       grade_point = VALUES(grade_point),
       entered_by = VALUES(entered_by),
       updated_at = CURRENT_TIMESTAMP`,
      [studentId, subjectId, semesterId, internal, practical, final, grade, point, req.user.id, 'DRAFT']
    );

    res.json({
      success: true,
      message: 'Marks entered successfully',
      totalMarks,
      grade,
      gradePoint: point
    });
  } catch (error) {
    console.error('Enter marks error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to enter marks'
    });
  }
};

// Publish Marks
const publishMarks = async (req, res) => {
  try {
    const { marksId } = req.params;

    // Verify teacher has access to this marks
    const [marks] = await db.execute(
      `SELECT m.* 
       FROM marks m
       JOIN teacher_subjects ts ON m.subject_id = ts.subject_id
       JOIN teachers t ON ts.teacher_id = t.id
       WHERE m.id = ? AND t.user_id = ?`,
      [marksId, req.user.id]
    );

    if (marks.length === 0) {
      return res.status(403).json({
        success: false,
        message: 'Marks not found or you do not have access'
      });
    }

    const mark = marks[0];

    if (mark.status === 'PUBLISHED') {
      return res.status(400).json({
        success: false,
        message: 'Marks already published'
      });
    }

    // Publish marks
    await db.execute(
      'UPDATE marks SET status = ?, published_by = ?, published_at = CURRENT_TIMESTAMP WHERE id = ?',
      ['PUBLISHED', req.user.id, marksId]
    );

    // Update GPA/CGPA
    await updateGPACGPA(mark.student_id, mark.semester_id);

    res.json({
      success: true,
      message: 'Marks published successfully. GPA/CGPA updated.'
    });
  } catch (error) {
    console.error('Publish marks error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to publish marks'
    });
  }
};

// Get marks for a subject
const getMarks = async (req, res) => {
  try {
    const { subjectId } = req.params;
    const { studentId } = req.query;

    // Verify teacher has access to this subject
    const [teachers] = await db.execute(
      'SELECT id FROM teachers WHERE user_id = ?',
      [req.user.id]
    );

    if (teachers.length === 0) {
      return res.status(404).json({
        success: false,
        message: 'Teacher not found'
      });
    }

    const actualTeacherId = teachers[0].id;

    const [assignments] = await db.execute(
      'SELECT subject_id FROM teacher_subjects WHERE teacher_id = ? AND subject_id = ?',
      [actualTeacherId, subjectId]
    );

    if (assignments.length === 0) {
      return res.status(403).json({
        success: false,
        message: 'You do not have access to this subject'
      });
    }

    // Build query
    let query = `
      SELECT m.*, s.name as student_name, s.student_id as student_id_number,
             sub.subject_name, sub.subject_code
      FROM marks m
      JOIN students s ON m.student_id = s.id
      JOIN subjects sub ON m.subject_id = sub.id
      WHERE m.subject_id = ?
    `;

    const params = [subjectId];

    if (studentId) {
      query += ' AND m.student_id = ?';
      params.push(studentId);
    }

    query += ' ORDER BY s.student_id ASC';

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

module.exports = {
  getAssignedSubjects,
  createStudent,
  getEnrolledStudents,
  deleteStudentEnrollment,
  updateAttendanceStatus,
  getAttendance,
  enterMarks,
  publishMarks,
  getMarks
};
