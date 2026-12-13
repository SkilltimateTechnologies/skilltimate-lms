type Progress = { totalLessons: number; completed: number; recent: number };
export function courseSummary(courses: Progress[]) {
  const counts = { finished: 0, active: 0, notStarted: 0 };
  for (const course of courses) {
    if (course.totalLessons > 0 && course.completed === course.totalLessons)
      counts.finished++;
    else if (course.completed || course.recent) counts.active++;
    else counts.notStarted++;
  }
  return counts;
}
