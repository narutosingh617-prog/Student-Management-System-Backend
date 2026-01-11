const bcrypt = require('bcryptjs');
const db = require('../database/connection');
const { generateToken } = require('../config/jwt');
const { validatePassword } = require('../utils/passwordValidator');
const { getClientIp } = require('../middleware/auth');

// Login controller
const login = async (req, res) => {
  try {
    const { email, phone, password } = req.body;

    if (!password) {
      return res.status(400).json({
        success: false,
        message: 'Password is required'
      });
    }

    if (!email && !phone) {
      return res.status(400).json({
        success: false,
        message: 'Email or phone is required'
      });
    }

    // Find user by email or phone
    let query = 'SELECT * FROM users WHERE status = ? AND (';
    const params = ['ACTIVE'];

    if (email) {
      query += 'email = ?';
      params.push(email);
    }

    if (phone) {
      if (email) query += ' OR ';
      query += 'phone = ?';
      params.push(phone);
    }

    query += ')';

    const [users] = await db.execute(query, params);

    if (users.length === 0) {
      // Log failed login attempt
      await db.execute(
        'INSERT INTO login_audit (email, phone, ip_address, user_agent, login_status, failure_reason) VALUES (?, ?, ?, ?, ?, ?)',
        [email || null, phone || null, getClientIp(req), req.headers['user-agent'] || '', 'FAILED', 'User not found']
      );

      return res.status(401).json({
        success: false,
        message: 'Invalid email/phone or password'
      });
    }

    const user = users[0];

    // Verify password
    const isPasswordValid = await bcrypt.compare(password, user.password);

    if (!isPasswordValid) {
      // Log failed login attempt
      await db.execute(
        'INSERT INTO login_audit (user_id, email, phone, ip_address, user_agent, login_status, failure_reason) VALUES (?, ?, ?, ?, ?, ?, ?)',
        [user.id, user.email, user.phone, getClientIp(req), req.headers['user-agent'] || '', 'FAILED', 'Invalid password']
      );

      return res.status(401).json({
        success: false,
        message: 'Invalid email/phone or password'
      });
    }

    // Log successful login
    await db.execute(
      'INSERT INTO login_audit (user_id, email, phone, ip_address, user_agent, login_status) VALUES (?, ?, ?, ?, ?, ?)',
      [user.id, user.email, user.phone, getClientIp(req), req.headers['user-agent'] || '', 'SUCCESS']
    );

    // Get user details based on role
    let userDetails = {
      id: user.id,
      email: user.email,
      phone: user.phone,
      role: user.role,
      mustChangePassword: user.must_change_password
    };

    if (user.role === 'teacher') {
      const [teachers] = await db.execute(
        'SELECT * FROM teachers WHERE user_id = ?',
        [user.id]
      );
      if (teachers.length > 0) {
        userDetails.teacherId = teachers[0].id;
        userDetails.name = teachers[0].name;
        userDetails.employeeId = teachers[0].employee_id;
      }
    } else if (user.role === 'student') {
      const [students] = await db.execute(
        'SELECT * FROM students WHERE user_id = ?',
        [user.id]
      );
      if (students.length > 0) {
        userDetails.studentId = students[0].id;
        userDetails.name = students[0].name;
        userDetails.studentIdNumber = students[0].student_id;
        userDetails.program = students[0].program;
        userDetails.currentSemester = students[0].current_semester;
      }
    }

    // Generate JWT token
    const token = generateToken({
      userId: user.id,
      email: user.email,
      role: user.role
    });

    res.json({
      success: true,
      message: 'Login successful',
      token,
      user: userDetails
    });
  } catch (error) {
    console.error('Login error:', error);
    res.status(500).json({
      success: false,
      message: 'Login failed. Please try again.'
    });
  }
};

// Change password controller
const changePassword = async (req, res) => {
  try {
    const { currentPassword, newPassword } = req.body;
    const userId = req.user.id;

    if (!currentPassword || !newPassword) {
      return res.status(400).json({
        success: false,
        message: 'Current password and new password are required'
      });
    }

    // Validate new password
    const validation = validatePassword(newPassword);
    if (!validation.isValid) {
      return res.status(400).json({
        success: false,
        message: 'Password validation failed',
        errors: validation.errors
      });
    }

    // Get current user
    const [users] = await db.execute(
      'SELECT password FROM users WHERE id = ?',
      [userId]
    );

    if (users.length === 0) {
      return res.status(404).json({
        success: false,
        message: 'User not found'
      });
    }

    // Verify current password
    const isPasswordValid = await bcrypt.compare(currentPassword, users[0].password);
    if (!isPasswordValid) {
      return res.status(401).json({
        success: false,
        message: 'Current password is incorrect'
      });
    }

    // Check password history (prevent reuse)
    const [passwordHistory] = await db.execute(
      'SELECT password_hash FROM password_history WHERE user_id = ? ORDER BY created_at DESC LIMIT 5',
      [userId]
    );

    for (const record of passwordHistory) {
      const isReused = await bcrypt.compare(newPassword, record.password_hash);
      if (isReused) {
        return res.status(400).json({
          success: false,
          message: 'New password cannot be the same as your last 5 passwords'
        });
      }
    }

    // Hash new password
    const hashedPassword = await bcrypt.hash(newPassword, 10);

    // Update password
    await db.execute(
      'UPDATE users SET password = ?, must_change_password = FALSE, updated_at = CURRENT_TIMESTAMP WHERE id = ?',
      [hashedPassword, userId]
    );

    // Save to password history
    await db.execute(
      'INSERT INTO password_history (user_id, password_hash) VALUES (?, ?)',
      [userId, hashedPassword]
    );

    res.json({
      success: true,
      message: 'Password changed successfully'
    });
  } catch (error) {
    console.error('Change password error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to change password. Please try again.'
    });
  }
};

// Get current user profile
const getProfile = async (req, res) => {
  try {
    const userId = req.user.id;
    const role = req.user.role;

    const [users] = await db.execute(
      'SELECT id, email, phone, role, status, created_at FROM users WHERE id = ?',
      [userId]
    );

    if (users.length === 0) {
      return res.status(404).json({
        success: false,
        message: 'User not found'
      });
    }

    let profile = users[0];

    if (role === 'teacher') {
      const [teachers] = await db.execute(
        'SELECT * FROM teachers WHERE user_id = ?',
        [userId]
      );
      if (teachers.length > 0) {
        profile.teacherDetails = teachers[0];
      }
    } else if (role === 'student') {
      const [students] = await db.execute(
        'SELECT * FROM students WHERE user_id = ?',
        [userId]
      );
      if (students.length > 0) {
        profile.studentDetails = students[0];
      }
    }

    res.json({
      success: true,
      profile
    });
  } catch (error) {
    console.error('Get profile error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to fetch profile'
    });
  }
};

module.exports = {
  login,
  changePassword,
  getProfile
};
