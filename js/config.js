/* Set 1E's classes, written into the code for now.
   Stage 1 moves all of this into the group's own record in Firestore. */

export const GROUP = 'main';   // everything shared lives under groups/main

/* Classes on the Assignments tab */
export const CLASSES = [
  { id: '1100', label: 'COMP 1100' },
  { id: '1113', label: 'COMP 1113' },
  { id: '1510', label: 'COMP 1510' },
  { id: '1537', label: 'COMP 1537' },
  { id: '1712', label: 'COMP 1712' },
  { id: '1800', label: 'COMP 1800' },
  { id: '1116', label: 'COMM 1116' }
];

/* Weekly timetable for the Schedule tab */
export const SCHEDULE = [
  { d: 1, s: '10:30', e: '13:20', cls: '1510', kind: 'Lab', name: 'Programming Methods', crn: '30389', room: 'DTC 665' },
  { d: 2, s: '08:30', e: '10:20', cls: '1800', kind: 'Lecture', name: 'Projects 1', crn: '46874', room: 'DTC 581' },
  { d: 2, s: '10:30', e: '12:20', cls: '1537', kind: 'Lab', name: 'Web Development 1', crn: '46871', room: 'DTC 665' },
  { d: 2, s: '13:30', e: '15:20', cls: '1800', kind: 'Lab', name: 'Projects 1', crn: '46879', room: 'DTC 688' },
  { d: 3, s: '08:30', e: '10:20', cls: '1116', kind: 'Lecture', name: 'Business Communications 1', crn: '44909', room: 'DTC 645' },
  { d: 3, s: '12:30', e: '14:20', cls: '1116', kind: 'Lab', name: 'Business Communications 1', crn: '34591', room: 'DTC 645' },
  { d: 4, s: '10:30', e: '12:20', cls: '1537', kind: 'Lecture', name: 'Web Development 1', crn: '46870', room: 'DTC 581' },
  { d: 4, s: '13:30', e: '14:20', cls: '1100', kind: 'Lecture', name: 'CST Program Fundamentals', crn: '44910', room: 'DTC 645' },
  { d: 4, s: '14:30', e: '17:20', cls: '1510', kind: 'Lecture', name: 'Programming Methods', crn: '44913', room: 'DTC 645' },
  { d: 5, s: '08:30', e: '10:20', cls: '1113', kind: 'Lecture', name: 'Applied Mathematics', crn: '44912', room: 'DTC 581' },
  { d: 5, s: '10:30', e: '12:20', cls: '1712', kind: 'Lab', name: 'Biz Analysis and System Design', crn: '45305', room: 'DTC 682' },
  { d: 5, s: '13:30', e: '15:20', cls: '1113', kind: 'Lab', name: 'Applied Mathematics', crn: '32204', room: 'DTC 688' },
  { d: 5, s: '15:30', e: '17:20', cls: '1712', kind: 'Lecture', name: 'Biz Analysis and System Design', crn: '45300', room: 'DTC 645' }
];

/* Grading setup for the Grades tab, from each course outline */
export const COURSES = [
  {id:'1510', code:'COMP 1510', name:'Programming Methods', cr:6, comps:[
    {n:'Quizzes & activities', w:15, it:'Quiz', c:11, pts:1}, {n:'Labs', w:15, it:'Lab', c:11},
    {n:'Term project', w:10, it:'Project', c:1}, {n:'Midterm', w:30, it:'Midterm', c:1, fixed:1}, {n:'Final', w:30, it:'Final', c:1, fixed:1}]},
  {id:'1537', code:'COMP 1537', name:'Web Development 1', cr:4, comps:[
    {n:'Assignments', w:24, it:'Assignment', c:3}, {n:'Labworks', w:16, it:'Lab', c:11}, {n:'Quizzes', w:10, it:'Quiz', c:10},
    {n:'Midterm', w:25, it:'Midterm', c:1, fixed:1}, {n:'Final', w:25, it:'Final', c:1, fixed:1}],
    note:'Assignments and labs only get marks once you demo them in person. No late work is accepted.'},
  {id:'1800', code:'COMP 1800', name:'Projects 1', cr:4, comps:[
    {n:'Active learning', w:20, it:'Activity', c:1}, {n:'Individual assignments', w:20, it:'Assignment', c:1},
    {n:'Team assignments', w:25, it:'Team assignment', c:1}, {n:'Final project: your code', w:15, it:'Your code', c:1},
    {n:'Final project: team', w:20, it:'Team project', c:1}],
    note:'To pass, the final project and every team assignment must be submitted, and you must take part in the final presentation. Team marks can be adjusted by peer evaluations.'},
  {id:'1113', code:'COMP 1113', name:'Applied Mathematics', cr:4, comps:[
    {n:'Quizzes', w:30, it:'Quiz', c:10}, {n:'Assignments', w:15, it:'Assignment', c:4},
    {n:'Midterm', w:25, it:'Midterm', c:1, fixed:1}, {n:'Final exam', w:30, it:'Final', c:1, fixed:1}]},
  {id:'1712', code:'COMP 1712', name:'Business Analysis and System Design', cr:4, comps:[
    {n:'Assignments & labs', w:50, it:'Assignment', c:10}, {n:'Midterm', w:20, it:'Midterm', c:1, fixed:1}, {n:'Final exam', w:30, it:'Final', c:1, fixed:1}],
    exams:[1,2], note:'You must also average at least 50% across the midterm and final exam to pass. This page weights that average by the exams’ weights (20 and 30); check with your instructor if it’s a plain average.'},
  {id:'1116', code:'COMM 1116', name:'Business Communications 1', cr:4, comps:[
    {n:'Video introduction', w:5, it:'Video', c:1}, {n:'Email assignments', w:30, it:'Email', c:2},
    {n:'Progress reports', w:15, it:'Report', c:1}, {n:'Analytical report', w:20, it:'Report', c:1},
    {n:'Oral presentations', w:30, it:'Presentation', c:2}], note:'No midterm or final exam in this course.'},
  {id:'1100', code:'COMP 1100', name:'CST Program Fundamentals', cr:1, pf:true,
    note:'Pass/fail. You pass by getting a passing grade on the Learning Plan, and you must contact the instructor if you miss more than 3 classes.'}
];
