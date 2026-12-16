// Server configuration binds the exception to one immutable account, never to
// an email, a request parameter or a role that can enter Studio.
export function testStudentId() {
  return process.env.LMS_TEST_STUDENT_ID || "";
}
export function isTestStudent(user: { id: unknown; role?: string | null }) {
  return user.role === "student" && !!user.id && user.id === testStudentId();
}
export function canPreviewContent(user: { id: unknown; role?: string | null }) {
  return user.role === "admin" || isTestStudent(user);
}
