/* Site-wide settings, and Set 1E's setup, used once to move Set 1E into the groups system.
   After that move, every group's classes, timetable and grading live in its own record in Firestore. */

export const SITE_NAME = "Michael's Assignment Calendar";

export const LIMITS = {
  groupName: 40,
  classes: 8,
  members: 100,
  groupsCreated: 5,
  displayName: 30,
  breaks: 10,
  archiveDays: 30   // an archived group can be deleted for good after this many days
};

/* The 8 class colours. Each class stores a number 0 to 7; the colours themselves live in css/styles.css */
export const COLOURS = ['Red', 'Orange', 'Gold', 'Green', 'Teal', 'Blue', 'Purple', 'Pink'];

/* Set 1E (BCIT CST, Fall 2026), as it was written into the code before groups.
   Class ids stay '1510' and so on, so every assignment already saved keeps its class. */
export const SET1E = {
  name: 'BCIT CST Set 1E Fall 2026',
  scheduleNote: 'Block COMP 1 E, from the timetable for the week of Sep 14.',
  classes: [
    { id: '1100', code: 'COMP 1100', name: 'CST Program Fundamentals', colour: 0, credits: 1,
      blocks: [{ d: 4, s: '13:30', e: '14:20', kind: 'Lecture', room: 'DTC 645', crn: '44910' }],
      grading: { pf: true, comps: [],
        note: 'Pass/fail. You pass by getting a passing grade on the Learning Plan, and you must contact the instructor if you miss more than 3 classes.' } },
    { id: '1113', code: 'COMP 1113', name: 'Applied Mathematics', colour: 1, credits: 4,
      blocks: [
        { d: 5, s: '08:30', e: '10:20', kind: 'Lecture', room: 'DTC 581', crn: '44912' },
        { d: 5, s: '13:30', e: '15:20', kind: 'Lab', room: 'DTC 688', crn: '32204' }],
      grading: { comps: [
        { n: 'Quizzes', w: 30, it: 'Quiz', c: 10 }, { n: 'Assignments', w: 15, it: 'Assignment', c: 4 },
        { n: 'Midterm', w: 25, it: 'Midterm', c: 1, fixed: 1 }, { n: 'Final exam', w: 30, it: 'Final', c: 1, fixed: 1 }] } },
    { id: '1510', code: 'COMP 1510', name: 'Programming Methods', colour: 2, credits: 6,
      blocks: [
        { d: 1, s: '10:30', e: '13:20', kind: 'Lab', room: 'DTC 665', crn: '30389' },
        { d: 4, s: '14:30', e: '17:20', kind: 'Lecture', room: 'DTC 645', crn: '44913' }],
      grading: { comps: [
        { n: 'Quizzes & activities', w: 15, it: 'Quiz', c: 11, pts: 1 }, { n: 'Labs', w: 15, it: 'Lab', c: 11 },
        { n: 'Term project', w: 10, it: 'Project', c: 1 }, { n: 'Midterm', w: 30, it: 'Midterm', c: 1, fixed: 1 },
        { n: 'Final', w: 30, it: 'Final', c: 1, fixed: 1 }] } },
    { id: '1537', code: 'COMP 1537', name: 'Web Development 1', colour: 3, credits: 4,
      blocks: [
        { d: 2, s: '10:30', e: '12:20', kind: 'Lab', room: 'DTC 665', crn: '46871' },
        { d: 4, s: '10:30', e: '12:20', kind: 'Lecture', room: 'DTC 581', crn: '46870' }],
      grading: { comps: [
        { n: 'Assignments', w: 24, it: 'Assignment', c: 3 }, { n: 'Labworks', w: 16, it: 'Lab', c: 11 },
        { n: 'Quizzes', w: 10, it: 'Quiz', c: 10 }, { n: 'Midterm', w: 25, it: 'Midterm', c: 1, fixed: 1 },
        { n: 'Final', w: 25, it: 'Final', c: 1, fixed: 1 }],
        note: 'Assignments and labs only get marks once you demo them in person. No late work is accepted.' } },
    { id: '1712', code: 'COMP 1712', name: 'Business Analysis and System Design', colour: 4, credits: 4,
      blocks: [
        { d: 5, s: '10:30', e: '12:20', kind: 'Lab', room: 'DTC 682', crn: '45305' },
        { d: 5, s: '15:30', e: '17:20', kind: 'Lecture', room: 'DTC 645', crn: '45300' }],
      grading: { comps: [
        { n: 'Assignments & labs', w: 50, it: 'Assignment', c: 10 }, { n: 'Midterm', w: 20, it: 'Midterm', c: 1, fixed: 1 },
        { n: 'Final exam', w: 30, it: 'Final', c: 1, fixed: 1 }],
        exams: [1, 2],
        note: 'You must also average at least 50% across the midterm and final exam to pass. This page weights that average by the exams’ weights (20 and 30); check with your instructor if it’s a plain average.' } },
    { id: '1800', code: 'COMP 1800', name: 'Projects 1', colour: 5, credits: 4,
      blocks: [
        { d: 2, s: '08:30', e: '10:20', kind: 'Lecture', room: 'DTC 581', crn: '46874' },
        { d: 2, s: '13:30', e: '15:20', kind: 'Lab', room: 'DTC 688', crn: '46879' }],
      grading: { comps: [
        { n: 'Active learning', w: 20, it: 'Activity', c: 1 }, { n: 'Individual assignments', w: 20, it: 'Assignment', c: 1 },
        { n: 'Team assignments', w: 25, it: 'Team assignment', c: 1 }, { n: 'Final project: your code', w: 15, it: 'Your code', c: 1 },
        { n: 'Final project: team', w: 20, it: 'Team project', c: 1 }],
        note: 'To pass, the final project and every team assignment must be submitted, and you must take part in the final presentation. Team marks can be adjusted by peer evaluations.' } },
    { id: '1116', code: 'COMM 1116', name: 'Business Communications 1', colour: 6, credits: 4,
      blocks: [
        { d: 3, s: '08:30', e: '10:20', kind: 'Lecture', room: 'DTC 645', crn: '44909' },
        { d: 3, s: '12:30', e: '14:20', kind: 'Lab', room: 'DTC 645', crn: '34591' }],
      grading: { comps: [
        { n: 'Video introduction', w: 5, it: 'Video', c: 1 }, { n: 'Email assignments', w: 30, it: 'Email', c: 2 },
        { n: 'Progress reports', w: 15, it: 'Report', c: 1 }, { n: 'Analytical report', w: 20, it: 'Report', c: 1 },
        { n: 'Oral presentations', w: 30, it: 'Presentation', c: 2 }],
        note: 'No midterm or final exam in this course.' } }
  ]
};
