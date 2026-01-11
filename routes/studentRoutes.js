const express = require('express');
const router = express.Router();
const studentController = require('../controllers/studentController');
const { authenticate, authorize } = require('../middleware/auth');

// All routes require authentication and Student role
router.use(authenticate);
router.use(authorize('student'));

// Subjects
router.get('/subjects', studentController.getMySubjects);

// Attendance
router.post('/attendance', studentController.submitAttendance);
router.get('/attendance', studentController.getMyAttendance);

// Marks
router.get('/marks', studentController.getMyMarks);

// GPA/CGPA
router.get('/gpa-cgpa', studentController.getMyGPACGPA);

// Fees
router.get('/fees', studentController.getMyFees);

module.exports = router;
