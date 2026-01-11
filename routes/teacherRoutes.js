const express = require('express');
const router = express.Router();
const teacherController = require('../controllers/teacherController');
const { authenticate, authorize } = require('../middleware/auth');

// All routes require authentication and Teacher role
router.use(authenticate);
router.use(authorize('teacher'));

// Get assigned subjects
router.get('/subjects', teacherController.getAssignedSubjects);

// Student management (limited to assigned subjects)
router.post('/students', teacherController.createStudent);
router.get('/subjects/:subjectId/students', teacherController.getEnrolledStudents);
router.delete('/enrollments/:enrollmentId', teacherController.deleteStudentEnrollment);

// Attendance management
router.get('/subjects/:subjectId/attendance', teacherController.getAttendance);
router.put('/attendance/:attendanceId/status', teacherController.updateAttendanceStatus);

// Marks management
router.get('/subjects/:subjectId/marks', teacherController.getMarks);
router.post('/marks', teacherController.enterMarks);
router.put('/marks/:marksId/publish', teacherController.publishMarks);

module.exports = router;
