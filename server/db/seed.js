'use strict';

const { hashPassword } = require('../utils/crypto');

function futureDate(daysAhead) {
  const d = new Date();
  d.setDate(d.getDate() + daysAhead);
  return d.toISOString().split('T')[0];
}

function seedDatabase(db) {
  const existing = db.prepare('SELECT COUNT(*) AS cnt FROM users').get();
  if (existing && existing.cnt > 0) return false;

  const demoPassHash = hashPassword('barter123');

  const users = [
    {
      full_name: 'Rahim Uddin',
      email: 'rahim@buet.ac.bd',
      university: 'Bangladesh University of Engineering and Technology (BUET)',
      department: 'CSE',
      bio: 'Product designer & frontend enthusiast who loves trading Figma/Photoshop workshops for React and backend architecture sessions.',
      availability: 'Weekends & Mon/Wed Evenings',
      avatar_url: '/assets/default-avatar.jpg',
      avatar_color: '#c85a32',
      teach_skills: ['UI/UX Design', 'Figma', 'Photoshop', 'HTML & CSS'],
      learn_skills: ['React', 'Node.js', 'Python', 'Public Speaking'],
      credits: 5,
    },
    {
      full_name: 'Sadia Akter',
      email: 'sadia@du.ac.bd',
      university: 'University of Dhaka (DU)',
      department: 'English & Literature',
      bio: 'Debate champion and IELTS mentor. Helping engineers polish pitch decks and communication while learning design tools.',
      availability: 'Sun, Tue, Thu Evenings',
      avatar_url: '',
      avatar_color: '#2e7d63',
      teach_skills: ['Public Speaking', 'English Writing', 'Pitch Deck', 'Debate'],
      learn_skills: ['Photoshop', 'UI/UX Design', 'Canva', 'Data Visualization'],
      credits: 6,
    },
    {
      full_name: 'Tanvir Hasan',
      email: 'tanvir@buet.ac.bd',
      university: 'Bangladesh University of Engineering and Technology (BUET)',
      department: 'CSE',
      bio: 'Full-stack React & Node.js builder. 3x hackathon finalist looking for sharp UI designers and ML teammates.',
      availability: 'Flexible / Late Evenings',
      avatar_url: '',
      avatar_color: '#3a648c',
      teach_skills: ['React', 'Node.js', 'TypeScript', 'PostgreSQL'],
      learn_skills: ['UI/UX Design', 'Figma', 'Machine Learning', 'Docker'],
      credits: 4,
    },
    {
      full_name: 'Nusrat Jahan',
      email: 'nusrat@nsu.edu',
      university: 'North South University (NSU)',
      department: 'ECE',
      bio: 'Applied AI student working on computer vision and NLP projects. Happy to teach Python & PyTorch in exchange for web or presentation skills.',
      availability: 'Fri–Sat Afternoons',
      avatar_url: '',
      avatar_color: '#7a528a',
      teach_skills: ['Python', 'Machine Learning', 'PyTorch', 'Data Analysis'],
      learn_skills: ['React', 'Figma', 'Public Speaking', 'Technical Writing'],
      credits: 5,
    },
    {
      full_name: 'Farhan Ahmed',
      email: 'farhan@bracu.ac.bd',
      university: 'BRAC University (BRACU)',
      department: 'CS',
      bio: 'Mobile developer (Flutter) and startup founder at campus incubator. Love exchanging growth & product strategy for video editing and branding.',
      availability: 'Weekday Nights',
      avatar_url: '',
      avatar_color: '#b3761b',
      teach_skills: ['Flutter', 'Dart', 'Firebase', 'Startup Strategy'],
      learn_skills: ['Video Editing', 'Photoshop', 'Node.js', 'SEO'],
      credits: 4,
    },
    {
      full_name: 'Tasnim Chowdhury',
      email: 'tasnim@iut-dhaka.edu',
      university: 'Islamic University of Technology (IUT)',
      department: 'SWE',
      bio: 'DevOps & Cloud learner, competitive programmer, and motion graphics hobbyist.',
      availability: 'Weekends',
      avatar_url: '',
      avatar_color: '#c4454d',
      teach_skills: ['C++', 'Algorithms', 'Video Editing', 'Docker'],
      learn_skills: ['Flutter', 'TypeScript', 'English Writing', 'UI/UX Design'],
      credits: 3,
    },
    {
      full_name: 'Mehedi Karim',
      email: 'mehedi@kuet.ac.bd',
      university: 'Khulna University of Engineering & Technology (KUET)',
      department: 'EEE',
      bio: 'Embedded systems & IoT maker building smart campus hardware. Trading Arduino/PCB basics for web dashboards.',
      availability: 'Thu–Sat Evenings',
      avatar_url: '',
      avatar_color: '#4f7c5b',
      teach_skills: ['Arduino', 'IoT', 'PCB Design', 'C Programming'],
      learn_skills: ['React', 'HTML & CSS', 'Python', 'Pitch Deck'],
      credits: 4,
    },
    {
      full_name: 'Rafiq Islam',
      email: 'rafiq@nu.ac.bd',
      university: 'National University (NU)',
      department: 'BBA • Dhaka College',
      bio: 'Freelance brand designer & Excel/business analytics mentor from National University. Happy to trade Graphic Design or Digital Marketing for Web Dev & Python!',
      availability: 'Evenings & Weekends',
      avatar_url: '',
      avatar_color: '#ea580c',
      teach_skills: ['Graphic Design', 'Excel', 'Digital Marketing', 'Canva'],
      learn_skills: ['HTML & CSS', 'Python', 'UI/UX Design', 'Public Speaking'],
      credits: 5,
    },
  ];

  const insertUser = db.prepare(`
    INSERT INTO users (
      full_name, email, password_hash, university, department, bio, availability,
      avatar_url, avatar_color, teach_skills, learn_skills, credits, is_verified
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1)
  `);

  const userIds = {};
  for (const u of users) {
    const info = insertUser.run(
      u.full_name,
      u.email,
      demoPassHash,
      u.university,
      u.department,
      u.bio,
      u.availability,
      u.avatar_url,
      u.avatar_color,
      JSON.stringify(u.teach_skills),
      JSON.stringify(u.learn_skills),
      u.credits
    );
    userIds[u.email] = Number(info.lastInsertRowid);
  }

  const rahimId = userIds['rahim@buet.ac.bd'];
  const sadiaId = userIds['sadia@du.ac.bd'];
  const tanvirId = userIds['tanvir@buet.ac.bd'];
  const nusratId = userIds['nusrat@nsu.edu'];
  const farhanId = userIds['farhan@bracu.ac.bd'];
  const tasnimId = userIds['tasnim@iut-dhaka.edu'];
  const mehediId = userIds['mehedi@kuet.ac.bd'];

  // Welcome credits ledger
  const insertTx = db.prepare(
    'INSERT INTO credit_transactions (user_id, barter_id, amount, reason) VALUES (?, ?, ?, ?)'
  );
  for (const id of Object.values(userIds)) {
    insertTx.run(id, null, 3, 'Welcome bonus — Cashless Barter starter credits');
  }

  // Barter Requests (1 completed, 1 accepted, 1 pending incoming for Rahim, 1 pending outgoing)
  const insertBarter = db.prepare(`
    INSERT INTO barter_requests (
      requester_id, recipient_id, mode, offered_skill, requested_skill, hours,
      message, schedule_note, status, completed_by
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  const b1 = Number(
    insertBarter.run(
      sadiaId,
      rahimId,
      'direct',
      'Public Speaking',
      'Photoshop',
      2,
      'Hey Rahim! Would love to trade a 2-hour pitch & public speaking coaching session for Photoshop poster basics.',
      'Completed over Google Meet — Sat 8 PM',
      'completed',
      rahimId
    ).lastInsertRowid
  );

  const b2 = Number(
    insertBarter.run(
      rahimId,
      tanvirId,
      'direct',
      'Figma',
      'React',
      2,
      'Can walk you through Figma Auto-Layout & design systems if you help me build custom React hooks!',
      'This Friday 7:30 PM on Discord',
      'accepted',
      null
    ).lastInsertRowid
  );

  insertBarter.run(
    nusratId,
    rahimId,
    'direct',
    'Python',
    'UI/UX Design',
    2,
    'Hi Rahim! Saw your UI/UX skills. I can teach you Python for data & automation in exchange for a UI critique + Figma walkthrough.',
    'Flexible this weekend',
    'pending',
    null
  );

  insertBarter.run(
    farhanId,
    tasnimId,
    'credits',
    'Barter Credits',
    'Video Editing',
    2,
    'Need help polishing our startup demo reel — offering 2 Barter Credits for a 2-hour hands-on editing session.',
    'Next week',
    'accepted',
    null
  );

  insertTx.run(rahimId, b1, 2, 'Earned +2 credits for verified campus mentorship');
  insertTx.run(sadiaId, b1, 3, 'Earned +3 credits from community pitch workshops');
  insertTx.run(tanvirId, b2, 1, 'Earned +1 credit for React office hours');

  // Reviews
  const insertReview = db.prepare(`
    INSERT INTO reviews (barter_id, reviewer_id, reviewee_id, rating, skill_tag, comment)
    VALUES (?, ?, ?, ?, ?, ?)
  `);
  insertReview.run(
    b1,
    sadiaId,
    rahimId,
    5,
    'Photoshop',
    'Super patient teacher! In two hours I went from zero to designing our entire debate club banner set.'
  );
  insertReview.run(
    b1,
    rahimId,
    sadiaId,
    5,
    'Public Speaking',
    'Sadia transformed how I structure hackathon pitches. Clear feedback and practical exercises!'
  );
  insertReview.run(
    null,
    nusratId,
    tanvirId,
    5,
    'React',
    'Tanvir explains state management cleanly and debugged our frontend in minutes.'
  );
  insertReview.run(
    null,
    mehediId,
    nusratId,
    5,
    'Python',
    'Great structured notebook walkthrough for Pandas and PyTorch!'
  );

  // Competitions
  const insertComp = db.prepare(`
    INSERT INTO competitions (
      title, organizer, category, description, prize, location, deadline,
      event_date, max_team_size, tags, external_url, created_by
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  const c1 = Number(
    insertComp.run(
      'NASA Space Apps Challenge — Dhaka',
      'BASIS & NASA Open Data',
      'hackathon',
      '48-hour global hackathon solving Earth & space challenges with open NASA datasets, web apps, AI, and storytelling.',
      'Global Nominee + 150,000 BDT Pool',
      'Hybrid • Dhaka / Online',
      futureDate(18),
      futureDate(25),
      5,
      JSON.stringify(['Hackathon', 'AI', 'Web Dev', 'UI/UX', 'Open Data']),
      'https://www.spaceappschallenge.org',
      tanvirId
    ).lastInsertRowid
  );

  const c2 = Number(
    insertComp.run(
      'BUET CSE Fest 2026 — National Hackathon',
      'BUET CSE Association',
      'hackathon',
      'Build real-world civic tech, fintech, or sustainability prototypes in 24 hours with mentors from top engineering teams.',
      '200,000 BDT Prize Pool',
      'BUET Campus, Dhaka',
      futureDate(12),
      futureDate(20),
      4,
      JSON.stringify(['React', 'Node.js', 'Python', 'System Design']),
      'https://cse.buet.ac.bd',
      rahimId
    ).lastInsertRowid
  );

  const c3 = Number(
    insertComp.run(
      'Campus Startup Pitch Cup',
      'BD Youth Founders Network',
      'startup',
      'Pitch your student-led MVP to angel investors and campus incubators. Looking for cross-functional tech, design, and business teams.',
      'Seed Grant + Mentorship',
      'BRACU Auditorium, Dhaka',
      futureDate(24),
      futureDate(34),
      4,
      JSON.stringify(['Startup', 'Pitch Deck', 'Product', 'Flutter']),
      '',
      farhanId
    ).lastInsertRowid
  );

  const c4 = Number(
    insertComp.run(
      'National UI/UX Designathon',
      'Design Bangladesh Collective',
      'design',
      'Redesign accessible digital public services in 36 hours. Open to student designers, researchers, and frontend prototypers.',
      '80,000 BDT + Internship Fast-Track',
      'Online',
      futureDate(9),
      futureDate(15),
      3,
      JSON.stringify(['Figma', 'UI/UX Design', 'Prototyping', 'Accessibility']),
      '',
      sadiaId
    ).lastInsertRowid
  );

  const c5 = Number(
    insertComp.run(
      'AI & Data Science Datathon',
      'NSU ACM SC',
      'coding',
      'Solve real Bangla NLP and forecasting challenges with reproducible ML pipelines and interactive evaluation dashboards.',
      '120,000 BDT + Cloud Credits',
      'NSU Campus / Kaggle',
      futureDate(29),
      futureDate(38),
      4,
      JSON.stringify(['Python', 'Machine Learning', 'PyTorch', 'Data Analysis']),
      '',
      nusratId
    ).lastInsertRowid
  );

  // Bookmarks
  db.prepare('INSERT INTO competition_bookmarks (user_id, competition_id) VALUES (?, ?)').run(rahimId, c1);
  db.prepare('INSERT INTO competition_bookmarks (user_id, competition_id) VALUES (?, ?)').run(rahimId, c2);

  // Teams
  const insertTeam = db.prepare(`
    INSERT INTO teams (
      name, type, competition_id, competition_name, description, skills_needed,
      max_size, deadline, university, require_portfolio, is_public, status, created_by
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, 'open', ?)
  `);
  const insertMember = db.prepare(
    'INSERT INTO team_members (team_id, user_id, role) VALUES (?, ?, ?)'
  );

  const t1 = Number(
    insertTeam.run(
      'OrbitCraft',
      'hackathon',
      c1,
      'NASA Space Apps Challenge — Dhaka',
      'Building an interactive satellite flood-risk visualizer for Bangladesh river basins using NASA Earthdata and a crisp React + Mapbox frontend.',
      JSON.stringify(['UI/UX Design', 'Python', 'Data Visualization']),
      4,
      futureDate(14),
      'Any University',
      0,
      tanvirId
    ).lastInsertRowid
  );
  insertMember.run(t1, tanvirId, 'Leader • Full-Stack');
  insertMember.run(t1, nusratId, 'ML & Data');

  const t2 = Number(
    insertTeam.run(
      'PixelPulse Studio',
      'competition',
      c4,
      'National UI/UX Designathon',
      'Designing a zero-friction bilingual accessibility kit for university learning portals. Looking for a frontend prototyper and UX writer!',
      JSON.stringify(['React', 'HTML & CSS', 'English Writing']),
      3,
      futureDate(8),
      'BUET / DU / Open',
      1,
      rahimId
    ).lastInsertRowid
  );
  insertMember.run(t2, rahimId, 'Leader • Product Designer');

  const t3 = Number(
    insertTeam.run(
      'CampusLoop MVP',
      'startup',
      c3,
      'Campus Startup Pitch Cup',
      'Building a peer-to-peer textbook & lab-kit sharing app for Bangladeshi campuses. Need a video editor for the pitch reel and a Node.js developer.',
      JSON.stringify(['Node.js', 'Video Editing', 'Pitch Deck']),
      4,
      futureDate(20),
      'Any University',
      0,
      farhanId
    ).lastInsertRowid
  );
  insertMember.run(t3, farhanId, 'Leader • Flutter');
  insertMember.run(t3, sadiaId, 'Pitch & Growth');

  const t4 = Number(
    insertTeam.run(
      'SmartGrid Lab',
      'project',
      c2,
      'BUET CSE Fest 2026 — National Hackathon',
      'IoT classroom energy monitor with live dashboard + anomaly alerts. Hardware prototype is ready — looking for React frontend and ML forecasting teammates.',
      JSON.stringify(['React', 'Machine Learning', 'UI/UX Design']),
      4,
      futureDate(11),
      'Any University',
      0,
      mehediId
    ).lastInsertRowid
  );
  insertMember.run(t4, mehediId, 'Leader • IoT & Hardware');

  // Pending team application for Rahim's team (PixelPulse Studio) so Manage Applications works immediately
  db.prepare(`
    INSERT INTO team_applications (team_id, user_id, skill_role, pitch, status)
    VALUES (?, ?, ?, ?, 'pending')
  `).run(
    t2,
    sadiaId,
    'English Writing & UX Copy',
    'Hey Rahim! I loved our last barter session — I can handle the UX copy, user research interviews, and final presentation deck!'
  );

  // Conversations & Messages
  const insertConv = db.prepare('INSERT INTO conversations (user_a, user_b) VALUES (?, ?)');
  const insertMsg = db.prepare(
    'INSERT INTO messages (conversation_id, sender_id, text, is_read) VALUES (?, ?, ?, ?)'
  );

  const conv1 = Number(insertConv.run(Math.min(rahimId, tanvirId), Math.max(rahimId, tanvirId)).lastInsertRowid);
  insertMsg.run(conv1, tanvirId, 'Hey Rahim! Excited for our Figma ↔ React skill swap this Friday.', 1);
  insertMsg.run(conv1, rahimId, 'Same here! I prepared a mini component library file in Figma for us to walk through.', 1);
  insertMsg.run(conv1, tanvirId, 'Awesome! Also check out our OrbitCraft team for NASA Space Apps if you want to jump in as designer.', 0);

  const conv2 = Number(insertConv.run(Math.min(rahimId, sadiaId), Math.max(rahimId, sadiaId)).lastInsertRowid);
  insertMsg.run(conv2, sadiaId, 'Thanks again for the Photoshop workshop! Just applied to your PixelPulse Studio team too.', 0);

  // Notifications for Rahim
  const insertNotif = db.prepare(`
    INSERT INTO notifications (user_id, type, title, body, link, is_read)
    VALUES (?, ?, ?, ?, ?, ?)
  `);
  insertNotif.run(
    rahimId,
    'barter',
    'New Barter Proposal from Nusrat Jahan',
    'Nusrat wants to trade Python for UI/UX Design (2 hrs).',
    '/barters',
    0
  );
  insertNotif.run(
    rahimId,
    'team',
    'New Team Application — PixelPulse Studio',
    'Sadia Akter applied as English Writing & UX Copy.',
    '/teams',
    0
  );
  insertNotif.run(
    rahimId,
    'review',
    'You received a 5★ review!',
    'Sadia Akter rated your Photoshop session 5/5.',
    '/profile',
    1
  );

  return true;
}

if (require.main === module) {
  const { getDb, closeDb } = require('./connection');
  const db = getDb();
  const seeded = seedDatabase(db);
  console.log(seeded ? 'Seeded Barter database with campus demo data.' : 'Database already contains data; skipped seeding.');
  closeDb();
}

module.exports = { seedDatabase };
