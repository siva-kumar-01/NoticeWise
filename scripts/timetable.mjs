import { PDFDocument, StandardFonts, rgb } from 'pdf-lib'
import { writeFileSync } from 'node:fs'
const doc = await PDFDocument.create(),
  p = doc.addPage([595, 842])
const bold = await doc.embedFont(StandardFonts.HelveticaBold)
const regular = await doc.embedFont(StandardFonts.Helvetica)
const green = rgb(0, 0.45, 0.34),
  ink = rgb(0.08, 0.17, 0.2)
const write = (text, x, y, size, font = regular, color = ink) =>
  p.drawText(text, { x, y, size, font, color })
write('NoticeWise    /    Examination Cell', 46, 774, 13, bold, green)
write('Mid-Semester Examination Schedule', 46, 710, 25, bold)
write('Computer Science     /     Year 3     /     Semester 5', 46, 678, 13)
write('All papers begin at 9:00 AM. Report 20 minutes before the exam.', 46, 633, 12)
write('Day 1 is the start date in your notice. Papers run on consecutive days.', 46, 612, 12)
const data = [
  ['Exam day', 'Paper', 'Room'],
  ['Day 1', 'Database Management Systems', 'A-204'],
  ['Day 2', 'Computer Networks', 'B-103'],
  ['Day 3', 'Operating Systems', 'A-207'],
  ['Day 4', 'Software Engineering', 'C-101'],
  ['Day 5', 'Theory of Computation', 'B-206'],
]
data.forEach((row, i) => {
  const y = 539 - i * 54
  p.drawRectangle({
    x: 46,
    y: y - 17,
    width: 503,
    height: 54,
    color: i === 0 ? green : i % 2 === 1 ? rgb(0.94, 0.98, 0.96) : rgb(1, 1, 1),
  })
  row.forEach((cell, j) =>
    write(cell, [60, 181, 471][j], y + 4, 12, i ? regular : bold, i ? ink : rgb(1, 1, 1)),
  )
})
write('Bring your hall ticket and university ID. For timetable conflicts, visit Block A.', 46, 186, 12)
write('NoticeWise   /   Sample academic document', 46, 61, 10, regular, green)
writeFileSync('public/mid-semester.pdf', await doc.save())
