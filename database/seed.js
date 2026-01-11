const bcrypt = require('bcryptjs');
const db = require('./connection');

// Seed script to create default Super Admin
const seedSuperAdmin = async () => {
  try {
    console.log('Seeding Super Admin...');

    const defaultPassword = process.env.DEFAULT_SUPER_ADMIN_PASSWORD || 'Hello12@#';
    const hashedPassword = await bcrypt.hash(defaultPassword, 10);

    // Check if super admin already exists
    const [existing] = await db.execute(
      'SELECT id FROM users WHERE role = ?',
      ['super_admin']
    );

    if (existing.length > 0) {
      console.log('Super Admin already exists. Skipping seed.');
      return;
    }

    // Insert super admin
    const [result] = await db.execute(
      'INSERT INTO users (email, phone, password, role, status, must_change_password) VALUES (?, ?, ?, ?, ?, ?)',
      ['admin@studentmanagement.com', '1234567890', hashedPassword, 'super_admin', 'ACTIVE', true]
    );

    // Save to password history
    await db.execute(
      'INSERT INTO password_history (user_id, password_hash) VALUES (?, ?)',
      [result.insertId, hashedPassword]
    );

    console.log('Super Admin created successfully!');
    console.log('Email: admin@studentmanagement.com');
    console.log('Phone: 1234567890');
    console.log('Password: Hello12@#');
    console.log('Please change the password on first login.');
  } catch (error) {
    console.error('Error seeding Super Admin:', error);
  }
};

// Run seed
if (require.main === module) {
  seedSuperAdmin()
    .then(() => {
      console.log('Seed completed.');
      process.exit(0);
    })
    .catch((error) => {
      console.error('Seed failed:', error);
      process.exit(1);
    });
}

module.exports = { seedSuperAdmin };
