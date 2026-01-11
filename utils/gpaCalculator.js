const db = require('../database/connection');

// Grade point mapping
const GRADE_POINTS = {
  'A+': 4.0,
  'A': 4.0,
  'A-': 3.7,
  'B+': 3.3,
  'B': 3.0,
  'B-': 2.7,
  'C+': 2.3,
  'C': 2.0,
  'C-': 1.7,
  'D+': 1.3,
  'D': 1.0,
  'F': 0.0
};

// Get grade and grade point based on total marks
const getGradeAndPoint = (totalMarks) => {
  if (totalMarks >= 90) return { grade: 'A+', point: 4.0 };
  if (totalMarks >= 85) return { grade: 'A', point: 4.0 };
  if (totalMarks >= 80) return { grade: 'A-', point: 3.7 };
  if (totalMarks >= 75) return { grade: 'B+', point: 3.3 };
  if (totalMarks >= 70) return { grade: 'B', point: 3.0 };
  if (totalMarks >= 65) return { grade: 'B-', point: 2.7 };
  if (totalMarks >= 60) return { grade: 'C+', point: 2.3 };
  if (totalMarks >= 55) return { grade: 'C', point: 2.0 };
  if (totalMarks >= 50) return { grade: 'C-', point: 1.7 };
  if (totalMarks >= 45) return { grade: 'D+', point: 1.3 };
  if (totalMarks >= 40) return { grade: 'D', point: 1.0 };
  return { grade: 'F', point: 0.0 };
};

// Calculate GPA for a specific semester
const calculateGPA = async (studentId, semesterId) => {
  try {
    // Get all published marks for the semester
    const [marks] = await db.execute(
      `SELECT m.*, s.credits 
       FROM marks m
       JOIN subjects s ON m.subject_id = s.id
       WHERE m.student_id = ? AND m.semester_id = ? AND m.status = 'PUBLISHED'`,
      [studentId, semesterId]
    );

    if (marks.length === 0) {
      return {
        semesterGPA: null,
        totalCredits: 0,
        totalGradePoints: 0
      };
    }

    let totalCredits = 0;
    let totalGradePoints = 0;

    for (const mark of marks) {
      const { grade_point, credits } = mark;
      if (grade_point !== null && credits !== null) {
        totalCredits += parseFloat(credits);
        totalGradePoints += parseFloat(grade_point) * parseFloat(credits);
      }
    }

    const semesterGPA = totalCredits > 0 ? totalGradePoints / totalCredits : null;

    return {
      semesterGPA: semesterGPA ? parseFloat(semesterGPA.toFixed(2)) : null,
      totalCredits: parseFloat(totalCredits.toFixed(2)),
      totalGradePoints: parseFloat(totalGradePoints.toFixed(2))
    };
  } catch (error) {
    console.error('Error calculating GPA:', error);
    throw error;
  }
};

// Calculate CGPA (cumulative from Semester 1 to current semester)
const calculateCGPA = async (studentId, currentSemesterId) => {
  try {
    // Get current semester number
    const [semesters] = await db.execute(
      'SELECT semester_number FROM semesters WHERE id = ?',
      [currentSemesterId]
    );

    if (semesters.length === 0) {
      throw new Error('Semester not found');
    }

    const currentSemesterNumber = semesters[0].semester_number;

    // Get all semesters from 1 to current semester
    const [allSemesters] = await db.execute(
      'SELECT id FROM semesters WHERE semester_number <= ? ORDER BY semester_number',
      [currentSemesterNumber]
    );

    let totalCredits = 0;
    let totalGradePoints = 0;

    for (const sem of allSemesters) {
      const gpaData = await calculateGPA(studentId, sem.id);
      if (gpaData.semesterGPA !== null) {
        totalCredits += gpaData.totalCredits;
        totalGradePoints += gpaData.totalGradePoints;
      }
    }

    const cgpa = totalCredits > 0 ? totalGradePoints / totalCredits : null;

    return {
      cgpa: cgpa ? parseFloat(cgpa.toFixed(2)) : null,
      totalCredits: parseFloat(totalCredits.toFixed(2)),
      totalGradePoints: parseFloat(totalGradePoints.toFixed(2))
    };
  } catch (error) {
    console.error('Error calculating CGPA:', error);
    throw error;
  }
};

// Update GPA/CGPA for a student in a semester
const updateGPACGPA = async (studentId, semesterId) => {
  try {
    const gpaData = await calculateGPA(studentId, semesterId);
    const cgpaData = await calculateCGPA(studentId, semesterId);

    // Insert or update GPA/CGPA record
    await db.execute(
      `INSERT INTO gpa_cgpa (student_id, semester_id, semester_gpa, cumulative_cgpa, total_credits, total_grade_points)
       VALUES (?, ?, ?, ?, ?, ?)
       ON DUPLICATE KEY UPDATE
       semester_gpa = VALUES(semester_gpa),
       cumulative_cgpa = VALUES(cumulative_cgpa),
       total_credits = VALUES(total_credits),
       total_grade_points = VALUES(total_grade_points),
       updated_at = CURRENT_TIMESTAMP`,
      [
        studentId,
        semesterId,
        gpaData.semesterGPA,
        cgpaData.cgpa,
        gpaData.totalCredits,
        gpaData.totalGradePoints
      ]
    );

    return {
      semesterGPA: gpaData.semesterGPA,
      cgpa: cgpaData.cgpa
    };
  } catch (error) {
    console.error('Error updating GPA/CGPA:', error);
    throw error;
  }
};

module.exports = {
  getGradeAndPoint,
  calculateGPA,
  calculateCGPA,
  updateGPACGPA,
  GRADE_POINTS
};
