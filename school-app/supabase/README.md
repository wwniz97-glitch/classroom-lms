# Supabase Setup

This folder contains the cloud database schema for the Classroom app.

1. Create a Supabase project at `https://database.new`.
2. Open **SQL Editor** and run [`schema.sql`](./schema.sql).
3. In **Authentication > Users**, create the first teacher account.
4. Find that user's UUID and promote it in SQL:

```sql
update public.profiles
set role = 'teacher', full_name = 'Мария Петрова', initials = 'МП'
where id = '<teacher-auth-user-uuid>';
```

New self-registered users are created as students. This is deliberate: teacher access can change grades and attendance.

## What the schema includes

- Profiles with roles, phone numbers and birth dates.
- Groups, group membership, lessons, attendance and grades.
- Homework assignments and submissions.
- Course materials, file metadata and material progress.
- Questions/messages.
- Quizzes, exams, questions, file answers, manual review and teacher comments.
- Invitations by phone.

## Migration note

The running prototype currently uses `school-app/server.py` and `school-app/data/store.json`.
To move real data into Supabase, first create a Supabase project and run `schema.sql`.
After that, create the first teacher in Supabase Auth, promote the teacher with the SQL above, then import or recreate groups/students/materials through the app.

The current local `store.json` contains demo users with local IDs, while Supabase Auth uses UUID users. Because of that, direct SQL import of users is not safe until the real Supabase Auth accounts exist.
