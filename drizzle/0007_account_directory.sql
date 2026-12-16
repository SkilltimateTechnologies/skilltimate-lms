-- Existing Better Auth IDs stay unchanged; email is only the verified contact.
CREATE VIEW `account_directory` AS
SELECT u.id AS user_id, u.name AS name, u.email AS username, p.email AS email
FROM `user` AS u
LEFT JOIN `student_personal_emails` AS p ON p.user_id = u.id;
