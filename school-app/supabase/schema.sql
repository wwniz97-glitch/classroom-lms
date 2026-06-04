-- Classroom cloud schema for Supabase.
-- Run this file in the Supabase SQL Editor for a new project.

create extension if not exists pgcrypto;

create type public.school_role as enum ('student', 'teacher', 'parent', 'admin');
create type public.attendance_status as enum ('present', 'late', 'absent');
create type public.assignment_status as enum ('draft', 'published', 'closed');
create type public.material_kind as enum ('video', 'audio', 'file', 'link');
create type public.assessment_kind as enum ('quiz', 'exam');
create type public.question_type as enum ('single', 'multiple', 'text', 'file');

create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  full_name text not null,
  initials text not null,
  role public.school_role not null default 'student',
  phone text unique,
  birth_date date,
  created_at timestamptz not null default now()
);

create table public.groups (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  course text not null,
  schedule_text text not null,
  teacher_id uuid not null references public.profiles(id) on delete restrict,
  created_at timestamptz not null default now()
);

create table public.group_members (
  group_id uuid not null references public.groups(id) on delete cascade,
  student_id uuid not null references public.profiles(id) on delete cascade,
  joined_at timestamptz not null default now(),
  primary key (group_id, student_id)
);

create table public.lessons (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references public.groups(id) on delete cascade,
  title text not null,
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  room_name text,
  is_live boolean not null default false,
  created_by uuid not null references public.profiles(id),
  created_at timestamptz not null default now()
);

create table public.assignments (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references public.groups(id) on delete cascade,
  lesson_id uuid references public.lessons(id) on delete set null,
  title text not null,
  instructions text not null,
  due_at timestamptz not null,
  status public.assignment_status not null default 'published',
  created_by uuid not null references public.profiles(id),
  created_at timestamptz not null default now()
);

create table public.submissions (
  id uuid primary key default gen_random_uuid(),
  assignment_id uuid not null references public.assignments(id) on delete cascade,
  student_id uuid not null references public.profiles(id) on delete cascade,
  answer_text text,
  attachment_url text,
  submitted_at timestamptz,
  grade integer check (grade between 2 and 5),
  teacher_comment text,
  unique (assignment_id, student_id)
);

create table public.invitations (
  id uuid primary key default gen_random_uuid(),
  token text not null unique,
  group_id uuid not null references public.groups(id) on delete cascade,
  phone text,
  accepted boolean not null default false,
  created_by uuid not null references public.profiles(id),
  created_at timestamptz not null default now()
);

create table public.files (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid references public.profiles(id) on delete set null,
  file_name text not null,
  content_type text not null,
  storage_path text not null,
  created_at timestamptz not null default now()
);

create table public.materials (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references public.groups(id) on delete cascade,
  kind public.material_kind not null,
  title text not null,
  description text,
  url text,
  file_id uuid references public.files(id) on delete set null,
  created_by uuid not null references public.profiles(id),
  created_at timestamptz not null default now(),
  check ((url is not null) or (file_id is not null))
);

create table public.material_progress (
  material_id uuid not null references public.materials(id) on delete cascade,
  student_id uuid not null references public.profiles(id) on delete cascade,
  viewed_at timestamptz not null default now(),
  primary key (material_id, student_id)
);

create table public.messages (
  id uuid primary key default gen_random_uuid(),
  sender_id uuid not null references public.profiles(id) on delete cascade,
  group_id uuid references public.groups(id) on delete cascade,
  body text not null,
  is_question boolean not null default true,
  created_at timestamptz not null default now()
);

create table public.assessments (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references public.groups(id) on delete cascade,
  kind public.assessment_kind not null default 'quiz',
  title text not null,
  time_limit_minutes integer not null default 0 check (time_limit_minutes >= 0),
  total_points integer not null default 0 check (total_points >= 0),
  created_by uuid not null references public.profiles(id),
  created_at timestamptz not null default now()
);

create table public.assessment_questions (
  id uuid primary key default gen_random_uuid(),
  assessment_id uuid not null references public.assessments(id) on delete cascade,
  position integer not null,
  question_type public.question_type not null,
  prompt text not null,
  points integer not null default 1 check (points > 0),
  options jsonb not null default '[]'::jsonb,
  correct jsonb not null default '[]'::jsonb,
  correct_text text,
  unique (assessment_id, position)
);

create table public.assessment_results (
  assessment_id uuid not null references public.assessments(id) on delete cascade,
  student_id uuid not null references public.profiles(id) on delete cascade,
  score integer not null default 0 check (score >= 0),
  auto_score integer not null default 0 check (auto_score >= 0),
  total integer not null default 0 check (total >= 0),
  answers jsonb not null default '[]'::jsonb,
  pending_review boolean not null default false,
  teacher_comment text not null default '',
  reviewed_by uuid references public.profiles(id) on delete set null,
  reviewed_at timestamptz,
  submitted_at timestamptz not null default now(),
  primary key (assessment_id, student_id)
);

create table public.attendance (
  lesson_id uuid not null references public.lessons(id) on delete cascade,
  student_id uuid not null references public.profiles(id) on delete cascade,
  status public.attendance_status not null default 'present',
  grade integer check (grade between 2 and 5),
  teacher_comment text,
  updated_at timestamptz not null default now(),
  primary key (lesson_id, student_id)
);

create or replace function public.is_group_teacher(target_group uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.groups
    where id = target_group and teacher_id = auth.uid()
  );
$$;

create or replace function public.is_group_student(target_group uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.group_members
    where group_id = target_group and student_id = auth.uid()
  );
$$;

create or replace function public.lesson_group(target_lesson uuid)
returns uuid
language sql
stable
security definer
set search_path = public
as $$
  select group_id from public.lessons where id = target_lesson;
$$;

create or replace function public.assignment_group(target_assignment uuid)
returns uuid
language sql
stable
security definer
set search_path = public
as $$
  select group_id from public.assignments where id = target_assignment;
$$;

alter table public.profiles enable row level security;
alter table public.groups enable row level security;
alter table public.group_members enable row level security;
alter table public.lessons enable row level security;
alter table public.assignments enable row level security;
alter table public.submissions enable row level security;
alter table public.attendance enable row level security;
alter table public.invitations enable row level security;
alter table public.files enable row level security;
alter table public.materials enable row level security;
alter table public.material_progress enable row level security;
alter table public.messages enable row level security;
alter table public.assessments enable row level security;
alter table public.assessment_questions enable row level security;
alter table public.assessment_results enable row level security;

create policy "Profiles may read themselves"
  on public.profiles for select to authenticated
  using (id = auth.uid());

create policy "Groups visible to teacher and members"
  on public.groups for select to authenticated
  using (teacher_id = auth.uid() or public.is_group_student(id));

create policy "Teacher creates groups"
  on public.groups for insert to authenticated
  with check (teacher_id = auth.uid());

create policy "Teacher updates own groups"
  on public.groups for update to authenticated
  using (teacher_id = auth.uid())
  with check (teacher_id = auth.uid());

create policy "Members visible to their teacher or self"
  on public.group_members for select to authenticated
  using (student_id = auth.uid() or public.is_group_teacher(group_id));

create policy "Teacher manages membership"
  on public.group_members for all to authenticated
  using (public.is_group_teacher(group_id))
  with check (public.is_group_teacher(group_id));

create policy "Lessons visible to group"
  on public.lessons for select to authenticated
  using (public.is_group_teacher(group_id) or public.is_group_student(group_id));

create policy "Teacher creates lessons"
  on public.lessons for insert to authenticated
  with check (public.is_group_teacher(group_id) and created_by = auth.uid());

create policy "Teacher updates lessons"
  on public.lessons for update to authenticated
  using (public.is_group_teacher(group_id))
  with check (public.is_group_teacher(group_id));

create policy "Assignments visible to group"
  on public.assignments for select to authenticated
  using (public.is_group_teacher(group_id) or public.is_group_student(group_id));

create policy "Teacher creates assignments"
  on public.assignments for insert to authenticated
  with check (public.is_group_teacher(group_id) and created_by = auth.uid());

create policy "Teacher updates assignments"
  on public.assignments for update to authenticated
  using (public.is_group_teacher(group_id))
  with check (public.is_group_teacher(group_id));

create policy "Student reads own submissions and teacher reads group"
  on public.submissions for select to authenticated
  using (
    student_id = auth.uid()
    or public.is_group_teacher(public.assignment_group(assignment_id))
  );

create policy "Student creates own submission"
  on public.submissions for insert to authenticated
  with check (student_id = auth.uid());

create policy "Student edits own submission"
  on public.submissions for update to authenticated
  using (student_id = auth.uid())
  with check (student_id = auth.uid());

create policy "Teacher checks submissions"
  on public.submissions for update to authenticated
  using (public.is_group_teacher(public.assignment_group(assignment_id)))
  with check (public.is_group_teacher(public.assignment_group(assignment_id)));

create policy "Attendance visible to student and teacher"
  on public.attendance for select to authenticated
  using (
    student_id = auth.uid()
    or public.is_group_teacher(public.lesson_group(lesson_id))
  );

create policy "Teacher creates attendance"
  on public.attendance for insert to authenticated
  with check (public.is_group_teacher(public.lesson_group(lesson_id)));

create policy "Teacher updates attendance"
  on public.attendance for update to authenticated
  using (public.is_group_teacher(public.lesson_group(lesson_id)))
  with check (public.is_group_teacher(public.lesson_group(lesson_id)));

create policy "Teacher manages invitations"
  on public.invitations for all to authenticated
  using (public.is_group_teacher(group_id))
  with check (public.is_group_teacher(group_id));

create policy "Files visible to owner"
  on public.files for select to authenticated
  using (owner_id = auth.uid());

create policy "Files created by owner"
  on public.files for insert to authenticated
  with check (owner_id = auth.uid());

create policy "Materials visible to group"
  on public.materials for select to authenticated
  using (public.is_group_teacher(group_id) or public.is_group_student(group_id));

create policy "Teacher manages materials"
  on public.materials for all to authenticated
  using (public.is_group_teacher(group_id))
  with check (public.is_group_teacher(group_id));

create policy "Material progress visible to student and teacher"
  on public.material_progress for select to authenticated
  using (
    student_id = auth.uid()
    or public.is_group_teacher((select group_id from public.materials where id = material_id))
  );

create policy "Student marks own material progress"
  on public.material_progress for insert to authenticated
  with check (student_id = auth.uid());

create policy "Messages visible to group or sender"
  on public.messages for select to authenticated
  using (
    sender_id = auth.uid()
    or group_id is null
    or public.is_group_teacher(group_id)
    or public.is_group_student(group_id)
  );

create policy "Authenticated users create messages"
  on public.messages for insert to authenticated
  with check (sender_id = auth.uid());

create policy "Assessments visible to group"
  on public.assessments for select to authenticated
  using (public.is_group_teacher(group_id) or public.is_group_student(group_id));

create policy "Teacher manages assessments"
  on public.assessments for all to authenticated
  using (public.is_group_teacher(group_id))
  with check (public.is_group_teacher(group_id));

create policy "Assessment questions visible to group"
  on public.assessment_questions for select to authenticated
  using (
    public.is_group_teacher((select group_id from public.assessments where id = assessment_id))
    or public.is_group_student((select group_id from public.assessments where id = assessment_id))
  );

create policy "Teacher manages assessment questions"
  on public.assessment_questions for all to authenticated
  using (public.is_group_teacher((select group_id from public.assessments where id = assessment_id)))
  with check (public.is_group_teacher((select group_id from public.assessments where id = assessment_id)));

create policy "Assessment results visible to owner and teacher"
  on public.assessment_results for select to authenticated
  using (
    student_id = auth.uid()
    or public.is_group_teacher((select group_id from public.assessments where id = assessment_id))
  );

create policy "Student creates own assessment result"
  on public.assessment_results for insert to authenticated
  with check (student_id = auth.uid());

create policy "Teacher reviews assessment result"
  on public.assessment_results for update to authenticated
  using (public.is_group_teacher((select group_id from public.assessments where id = assessment_id)))
  with check (public.is_group_teacher((select group_id from public.assessments where id = assessment_id)));

create or replace function public.create_student_profile()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.profiles (id, full_name, initials, role, phone, birth_date)
  values (
    new.id,
    coalesce(new.raw_user_meta_data ->> 'full_name', split_part(new.email, '@', 1)),
    coalesce(new.raw_user_meta_data ->> 'initials', 'ST'),
    'student',
    new.raw_user_meta_data ->> 'phone',
    nullif(new.raw_user_meta_data ->> 'birth_date', '')::date
  );
  return new;
end;
$$;

create trigger create_profile_after_signup
  after insert on auth.users
  for each row execute procedure public.create_student_profile();

-- For security, new signups are students. Promote teachers only in the SQL Editor
-- or through a protected admin workflow:
-- update public.profiles set role = 'teacher' where id = '<teacher-auth-user-uuid>';
