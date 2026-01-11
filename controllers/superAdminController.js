const bcrypt = require('bcryptjs');
const db = require('../database/connection');
const { validatePassword } = require('../utils/passwordValidator');
const { getClientIp } = require('../middleware/auth');

// Create Teacher
const createTeacher = async (req, res) => {
  try {
    const { email, phone, password, name, employeeId, department } = req.body;

    if (!email || !phone || !password || !name || !employeeId) {
      return res.status(400).json({
        success: false,
        message: 'Email, phone, password, name, and employee ID are required'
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

    // Check if employee ID already exists
    const [existingTeachers] = await db.execute(
      'SELECT id FROM teachers WHERE employee_id = ?',
      [employeeId]
    );

    if (existingTeachers.length > 0) {
      return res.status(400).json({
        success: false,
        message: 'Employee ID already exists'
      });
    }

    // Hash password
    const hashedPassword = await bcrypt.hash(password, 10);

    // Create user
    const [userResult] = await db.execute(
      'INSERT INTO users (email, phone, password, role, status, must_change_password) VALUES (?, ?, ?, ?, ?, ?)',
      [email, phone, hashedPassword, 'teacher', 'ACTIVE', true]
    );

    const userId = userResult.insertId;

    // Create teacher
    await db.execute(
      'INSERT INTO teachers (user_id, name, employee_id, department) VALUES (?, ?, ?, ?)',
      [userId, name, employeeId, department || null]
    );

    // Save to password history
    await db.execute(
      'INSERT INTO password_history (user_id, password_hash) VALUES (?, ?)',
      [userId, hashedPassword]
    );

    res.status(201).json({
      success: true,
      message: 'Teacher created successfully',
      teacher: {
        id: userId,
        email,
        phone,
        name,
        employeeId,
        department
      }
    });
  } catch (error) {
    console.error('Create teacher error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to create teacher'
    });
  }
};

// Create Student
const createStudent = async (req, res) => {
  try {
    const { email, phone, password, name, studentId, program, currentSemester } = req.body;

    if (!email || !phone || !password || !name || !studentId || !program) {
      return res.status(400).json({
        success: false,
        message: 'Email, phone, password, name, student ID, and program are required'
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

    // Validate semester
    if (currentSemester && (currentSemester < 1 || currentSemester > 8)) {
      return res.status(400).json({
        success: false,
        message: 'Current semester must be between 1 and 8'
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

    if (existingStudents.length > 0) {
      return res.status(400).json({
        success: false,
        message: 'Student ID already exists'
      });
    }

    // Hash password
    const hashedPassword = await bcrypt.hash(password, 10);

    // Create user
    const [userResult] = await db.execute(
      'INSERT INTO users (email, phone, password, role, status, must_change_password) VALUES (?, ?, ?, ?, ?, ?)',
      [email, phone, hashedPassword, 'student', 'ACTIVE', true]
    );

    const userId = userResult.insertId;

    // Create student
    await db.execute(
      'INSERT INTO students (user_id, student_id, name, program, current_semester) VALUES (?, ?, ?, ?, ?)',
      [userId, studentId, name, program, currentSemester || 1]
    );

    // Save to password history
    await db.execute(
      'INSERT INTO password_history (user_id, password_hash) VALUES (?, ?)',
      [userId, hashedPassword]
    );

    res.status(201).json({
      success: true,
      message: 'Student created successfully',
      student: {
        id: userId,
        email,
        phone,
        name,
        studentId,
        program,
        currentSemester: currentSemester || 1
      }
    });
  } catch (error) {
    console.error('Create student error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to create student'
    });
  }
};

// Create Semester
const createSemester = async (req, res) => {
  try {
    const { semesterNumber, name, academicYear } = req.body;

    if (!semesterNumber || !name) {
      return res.status(400).json({
        success: false,
        message: 'Semester number and name are required'
      });
    }

    if (semesterNumber < 1 || semesterNumber > 8) {
      return res.status(400).json({
        success: false,
        message: 'Semester number must be between 1 and 8'
      });
    }

    // Check if semester already exists
    const [existingSemesters] = await db.execute(
      'SELECT id FROM semesters WHERE semester_number = ?',
      [semesterNumber]
    );

    if (existingSemesters.length > 0) {
      return res.status(400).json({
        success: false,
        message: 'Semester already exists'
      });
    }

    await db.execute(
      'INSERT INTO semesters (semester_number, name, academic_year, status, created_by) VALUES (?, ?, ?, ?, ?)',
      [semesterNumber, name, academicYear || null, 'ACTIVE', req.user.id]
    );

    res.status(201).json({
      success: true,
      message: 'Semester created successfully'
    });
  } catch (error) {
    console.error('Create semester error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to create semester'
    });
  }
};

// Create Subject
const createSubject = async (req, res) => {
  try {
    const { semesterId, subjectCode, subjectName, credits } = req.body;

    if (!semesterId || !subjectCode || !subjectName) {
      return res.status(400).json({
        success: false,
        message: 'Semester ID, subject code, and subject name are required'
      });
    }

    // Check if semester exists
    const [semesters] = await db.execute(
      'SELECT id FROM semesters WHERE id = ? AND status = ?',
      [semesterId, 'ACTIVE']
    );

    if (semesters.length === 0) {
      return res.status(404).json({
        success: false,
        message: 'Semester not found or inactive'
      });
    }

    // Check if subject already exists in this semester
    const [existingSubjects] = await db.execute(
      'SELECT id FROM subjects WHERE semester_id = ? AND subject_code = ?',
      [semesterId, subjectCode]
    );

    if (existingSubjects.length > 0) {
      return res.status(400).json({
        success: false,
        message: 'Subject already exists in this semester'
      });
    }

    await db.execute(
      'INSERT INTO subjects (semester_id, subject_code, subject_name, credits, status) VALUES (?, ?, ?, ?, ?)',
      [semesterId, subjectCode, subjectName, credits || 3.00, 'ACTIVE']
    );

    res.status(201).json({
      success: true,
      message: 'Subject created successfully'
    });
  } catch (error) {
    console.error('Create subject error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to create subject'
    });
  }
};

// Assign Teacher to Subject
const assignTeacherToSubject = async (req, res) => {
  try {
    const { teacherId, subjectId } = req.body;

    if (!teacherId || !subjectId) {
      return res.status(400).json({
        success: false,
        message: 'Teacher ID and subject ID are required'
      });
    }

    // Check if teacher exists
    const [teachers] = await db.execute(
      'SELECT id FROM teachers WHERE id = ?',
      [teacherId]
    );

    if (teachers.length === 0) {
      return res.status(404).json({
        success: false,
        message: 'Teacher not found'
      });
    }

    // Check if subject exists
    const [subjects] = await db.execute(
      'SELECT id FROM subjects WHERE id = ? AND status = ?',
      [subjectId, 'ACTIVE']
    );

    if (subjects.length === 0) {
      return res.status(404).json({
        success: false,
        message: 'Subject not found or inactive'
      });
    }

    // Check if assignment already exists
    const [existingAssignments] = await db.execute(
      'SELECT id FROM teacher_subjects WHERE teacher_id = ? AND subject_id = ?',
      [teacherId, subjectId]
    );

    if (existingAssignments.length > 0) {
      return res.status(400).json({
        success: false,
        message: 'Teacher already assigned to this subject'
      });
    }

    await db.execute(
      'INSERT INTO teacher_subjects (teacher_id, subject_id, assigned_by) VALUES (?, ?, ?)',
      [teacherId, subjectId, req.user.id]
    );

    res.status(201).json({
      success: true,
      message: 'Teacher assigned to subject successfully'
    });
  } catch (error) {
    console.error('Assign teacher error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to assign teacher'
    });
  }
};

// Soft Delete Entity (Generic)
const softDeleteEntity = async (req, res) => {
  try {
    const { entityType, entityId, reason } = req.body;

    if (!entityType || !entityId) {
      return res.status(400).json({
        success: false,
        message: 'Entity type and entity ID are required'
      });
    }

    let tableName, statusColumn, idColumn;
    const validTypes = ['semester', 'subject', 'teacher', 'student'];

    if (!validTypes.includes(entityType.toLowerCase())) {
      return res.status(400).json({
        success: false,
        message: 'Invalid entity type. Valid types: semester, subject, teacher, student'
      });
    }

    switch (entityType.toLowerCase()) {
      case 'semester':
        tableName = 'semesters';
        statusColumn = 'status';
        idColumn = 'id';
        break;
      case 'subject':
        tableName = 'subjects';
        statusColumn = 'status';
        idColumn = 'id';
        break;
      case 'teacher':
        tableName = 'users';
        statusColumn = 'status';
        idColumn = 'id';
        // Get teacher's user_id
        const [teachers] = await db.execute(
          'SELECT user_id FROM teachers WHERE id = ?',
          [entityId]
        );
        if (teachers.length === 0) {
          return res.status(404).json({
            success: false,
            message: 'Teacher not found'
          });
        }
        entityId = teachers[0].user_id;
        break;
      case 'student':
        tableName = 'users';
        statusColumn = 'status';
        idColumn = 'id';
        // Get student's user_id
        const [students] = await db.execute(
          'SELECT user_id FROM students WHERE id = ?',
          [entityId]
        );
        if (students.length === 0) {
          return res.status(404).json({
            success: false,
            message: 'Student not found'
          });
        }
        entityId = students[0].user_id;
        break;
    }

    // Update status to ARCHIVED
    await db.execute(
      `UPDATE ${tableName} SET ${statusColumn} = 'ARCHIVED', updated_at = CURRENT_TIMESTAMP WHERE ${idColumn} = ?`,
      [entityId]
    );

    // For semesters and subjects, also set deleted_at
    if (entityType.toLowerCase() === 'semester' || entityType.toLowerCase() === 'subject') {
      await db.execute(
        `UPDATE ${tableName} SET deleted_at = CURRENT_TIMESTAMP WHERE ${idColumn} = ?`,
        [entityId]
      );
    }

    // Log deletion
    await db.execute(
      'INSERT INTO delete_logs (user_id, entity_type, entity_id, reason, ip_address) VALUES (?, ?, ?, ?, ?)',
      [req.user.id, entityType, entityId, reason || 'No reason provided', getClientIp(req)]
    );

    res.json({
      success: true,
      message: `${entityType} soft deleted successfully`
    });
  } catch (error) {
    console.error('Soft delete error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to delete entity'
    });
  }
};

// Create Fee
const createFee = async (req, res) => {
  try {
    const {
      studentId,
      semesterId,
      academicYear,
      admissionFee,
      semesterFee,
      labFee,
      examFee,
      fineDue,
      scholarshipDiscount,
      dueDate
    } = req.body;

    if (!studentId || !semesterId || !academicYear) {
      return res.status(400).json({
        success: false,
        message: 'Student ID, semester ID, and academic year are required'
      });
    }

    // Check if student exists
    const [students] = await db.execute(
      'SELECT id FROM students WHERE id = ?',
      [studentId]
    );

    if (students.length === 0) {
      return res.status(404).json({
        success: false,
        message: 'Student not found'
      });
    }

    // Check if semester exists
    const [semesters] = await db.execute(
      'SELECT id FROM semesters WHERE id = ?',
      [semesterId]
    );

    if (semesters.length === 0) {
      return res.status(404).json({
        success: false,
        message: 'Semester not found'
      });
    }

    // Check if fee already exists for this student-semester-year
    const [existingFees] = await db.execute(
      'SELECT id FROM fees WHERE student_id = ? AND semester_id = ? AND academic_year = ?',
      [studentId, semesterId, academicYear]
    );

    if (existingFees.length > 0) {
      return res.status(400).json({
        success: false,
        message: 'Fee record already exists for this student, semester, and academic year'
      });
    }

    await db.execute(
      `INSERT INTO fees 
       (student_id, semester_id, academic_year, admission_fee, semester_fee, lab_fee, exam_fee, fine_due, scholarship_discount, due_date, created_by) 
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        studentId,
        semesterId,
        academicYear,
        admissionFee || 0,
        semesterFee || 0,
        labFee || 0,
        examFee || 0,
        fineDue || 0,
        scholarshipDiscount || 0,
        dueDate || null,
        req.user.id
      ]
    );

    res.status(201).json({
      success: true,
      message: 'Fee created successfully'
    });
  } catch (error) {
    console.error('Create fee error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to create fee'
    });
  }
};

// Get all teachers
const getAllTeachers = async (req, res) => {
  try {
    const [teachers] = await db.execute(
      `SELECT t.*, u.email, u.phone, u.status 
       FROM teachers t 
       JOIN users u ON t.user_id = u.id 
       ORDER BY t.created_at DESC`
    );

    res.json({
      success: true,
      teachers
    });
  } catch (error) {
    console.error('Get teachers error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to fetch teachers'
    });
  }
};

// Get all students
const getAllStudents = async (req, res) => {
  try {
    const [students] = await db.execute(
      `SELECT s.*, u.email, u.phone, u.status 
       FROM students s 
       JOIN users u ON s.user_id = u.id 
       ORDER BY s.created_at DESC`
    );

    res.json({
      success: true,
      students
    });
  } catch (error) {
    console.error('Get students error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to fetch students'
    });
  }
};

// Get all semesters
const getAllSemesters = async (req, res) => {
  try {
    const [semesters] = await db.execute(
      'SELECT * FROM semesters ORDER BY semester_number ASC'
    );

    res.json({
      success: true,
      semesters
    });
  } catch (error) {
    console.error('Get semesters error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to fetch semesters'
    });
  }
};

// Get all subjects
const getAllSubjects = async (req, res) => {
  try {
    const { semesterId } = req.query;

    let query = `
      SELECT s.*, sem.semester_number, sem.name as semester_name 
      FROM subjects s 
      JOIN semesters sem ON s.semester_id = sem.id
    `;

    const params = [];

    if (semesterId) {
      query += ' WHERE s.semester_id = ?';
      params.push(semesterId);
    }

    query += ' ORDER BY s.created_at DESC';

    const [subjects] = await db.execute(query, params);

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
  createTeacher,
  createStudent,
  createSemester,
  createSubject,
  assignTeacherToSubject,
  softDeleteEntity,
  createFee,
  getAllTeachers,
  getAllStudents,
  getAllSemesters,
  getAllSubjects
};
