export function seed(now = new Date()) {
  const date = (delta, hour, minute = 0) => {
    const d = new Date(now)
    d.setDate(d.getDate() + delta)
    d.setHours(hour, minute, 0, 0)
    return d.toISOString()
  }
  const ago = (hours) => new Date(now.getTime() - hours * 36e5).toISOString()
  const add = now.getHours() === 23 && now.getMinutes() >= 45 ? 1 : 0
  const fmt = (iso) => new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'long' })
  const notices = []
  function notice(id, hours, category, source, title, summary, body, fields = {}, prior) {
    const base = {
      id,
      version: 1,
      created: ago(hours),
      category,
      source,
      title,
      summary,
      body,
      department: 'All',
      year: 'All',
      important: false,
      due: '',
      attachment: '',
      ...fields,
    }
    if (prior) {
      notices.push({ ...base, ...prior })
      base.version = 2
    }
    notices.push(base)
  }
  notice(
    'midsem',
    2,
    'Exams',
    'Examination Cell',
    'Mid-Semester Examination Schedule',
    'The mid-semester examination timetable for Semester 5 is now available. Check your subject dates and exam halls in the attached schedule.',
    'Written exams begin on ' +
      fmt(date(9, 9)) +
      ' at 9:00 AM. Bring your university ID and hall ticket. Arrive 20 minutes before the start of each paper.\n\nIf two papers overlap, contact the Examination Cell in Block A within two working days. The timetable lists each paper by exam day.',
    { year: '3', important: true, attachment: 'Mid-Semester Timetable.pdf' },
  )
  notice(
    'dbms',
    5,
    'Assignments',
    'Dr. Priya Nair',
    'DBMS Lab Assignment 4',
    'The submission deadline for Lab Assignment 4 on SQL joins and subqueries has been extended. Upload your work to the course portal.',
    'Submit one PDF with your queries and screenshots of the results. Include your name and roll number on the first page.\n\nUse the library database from the last session. Include an inner join, a left join and a nested query. Previous submissions are still valid.',
    { department: 'Computer Science', year: '3', due: date(add, 23, 59) },
    {
      created: ago(48),
      due: date(add - 1, 17),
      summary: 'Submit Lab Assignment 4 on SQL joins and subqueries to the course portal.',
    },
  )
  notice(
    'placement',
    8,
    'Placements',
    'Placement Office',
    'Campus Placement Registration',
    'Registration is open for the next campus recruitment drive. Update your profile and submit your résumé before registration closes.',
    'Open the placement portal and select the campus recruitment drive. Check the contact information on your profile before submitting. Shortlisted students will receive an interview schedule.',
    { due: date(2, 17), year: '3' },
  )
  notice(
    'workshop',
    20,
    'Events',
    'Tech Club',
    'AI & Robotics Workshop',
    'Reserve your seat for a hands-on workshop on robotics and computer vision in the Innovation Lab.',
    'Sign up at the Tech Club desk in the student centre. Students will work in groups of three. Bring a charged laptop. The workshop starts at 10 AM on ' +
      fmt(date(6, 10)) +
      '.',
    { due: date(4, 16) },
  )
  notice(
    'library',
    32,
    'General',
    'Central Library',
    'Extended Library Hours',
    'The central library will stay open until 10 PM on weekdays during the examination period.',
    'The reading room and computer lab will remain open. The circulation desk closes at 8 PM. Show your student ID at the entrance.',
    {},
    {
      created: ago(72),
      summary:
        'The central library will stay open until 9 PM on weekdays during the examination period.',
    },
  )
  notice(
    'quiz',
    45,
    'Exams',
    'Prof. Arjun Rao',
    'Computer Networks Quiz',
    'The next quiz covers routing protocols and subnetting. Review the practice problems discussed in class.',
    'Report to lecture hall 204 by 10 AM on ' + fmt(date(8, 10)) + '. No calculators are needed.',
    { department: 'Computer Science', due: date(8, 10) },
  )
  notice(
    'project',
    100,
    'Assignments',
    'Dr. Meera Patel',
    'Project Proposal Submission',
    'Submit a one-page outline of your software engineering project for feedback.',
    'Use the project portal to upload the proposal as a PDF. List all group members and their roles.',
    { department: 'Computer Science', due: date(-2, 16) },
  )
  notice(
    'circuits',
    7,
    'Assignments',
    'Prof. Asha Sen',
    'Circuit Design Lab Report',
    'Submit the first experiment report for feedback.',
    'Include your circuit diagram, measurements and observations in a single document.',
    { department: 'Electronics', due: date(3, 14) },
  )
  return notices
}
