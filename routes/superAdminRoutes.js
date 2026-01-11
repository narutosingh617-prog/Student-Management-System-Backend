const express = require('express');
const router = express.Router();
const superAdminController = require('../controllers/superAdminController');
const { authenticate, authorize } = require('../middleware/auth');

// All routes require authentication and Super Admin role
router.use(authenticate);
router.use(authorize('super_admin'));

// Teacher management
router.post('/teachers', superAdminController.createTeacher);
router.get('/teachers', superAdminController.getAllTeachers);

// Student management
router.post('/students', superAdminController.createStudent);
router.get('/students', superAdminController.getAllStudents);

// Semester management
router.post('/semesters', superAdminController.createSemester);
router.get('/semesters', superAdminController.getAllSemesters);

// Subject management
router.post('/subjects', superAdminController.createSubject);
router.get('/subjects', superAdminController.getAllSubjects);

// Assign teacher to subject
router.post('/assign-teacher', superAdminController.assignTeacherToSubject);

// Soft delete entities
router.post('/delete', superAdminController.softDeleteEntity);

// Fee management
router.post('/fees', superAdminController.createFee);

module.exports = router;
