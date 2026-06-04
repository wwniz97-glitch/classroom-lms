export const navItems = [
  { id: "today", title: "Сегодня", icon: "home" },
  { id: "courses", title: "Курсы", icon: "course" },
  { id: "schedule", title: "Расписание", icon: "calendar" },
  { id: "groups", title: "Группы", icon: "group", roles: ["teacher"] },
  { id: "homework", title: "Домашнее задание", icon: "book" },
  { id: "assessments", title: "Тесты", icon: "quiz" },
  { id: "progress", title: "Успеваемость", icon: "chart" },
  { id: "messages", title: "Сообщения", icon: "message" },
  { id: "management", title: "Управление", icon: "settings", roles: ["teacher"] }
];

export const profiles = {
  student: { name: "Анна Кузнецова", initials: "АК", label: "Ученик" },
  teacher: { name: "Мария Петрова", initials: "МП", label: "Преподаватель" }
};

export const lessons = [
  {
    id: "speaking",
    day: "mon",
    time: "16:00",
    end: "17:00",
    title: "Разговорная практика",
    subject: "Английский B1",
    group: "B1-07",
    live: true,
    students: 12
  },
  {
    id: "grammar",
    day: "mon",
    time: "18:30",
    end: "19:30",
    title: "Настоящее продолженное время",
    subject: "Английский B1",
    group: "B1-07",
    live: false,
    students: 12
  },
  {
    id: "listening",
    day: "wed",
    time: "17:00",
    end: "18:00",
    title: "Практика аудирования",
    subject: "Английский B1",
    group: "B1-07",
    live: false,
    students: 12
  }
];

export const students = [
  { id: "anna", name: "Анна Кузнецова", attendance: "present", grade: "5" },
  { id: "ilya", name: "Илья Смирнов", attendance: "late", grade: "4" },
  { id: "daria", name: "Дарья Ким", attendance: "present", grade: "5" },
  { id: "maxim", name: "Максим Орлов", attendance: "absent", grade: "" },
  { id: "sofia", name: "София Волкова", attendance: "present", grade: "4" }
];

export const groups = [
  {
    id: "b1-07",
    title: "B1-07",
    course: "Английский B1",
    schedule: "Пн, Ср · 16:00",
    studentIds: ["anna", "ilya", "daria", "maxim", "sofia"]
  },
  {
    id: "a2-03",
    title: "A2-03",
    course: "Английский A2",
    schedule: "Вт, Чт · 18:30",
    studentIds: ["daria", "sofia"]
  }
];

export const homework = [
  {
    id: "hw-1",
    title: "Диалог в аэропорту",
    lesson: "Разговорная практика",
    due: "Сегодня, 20:00",
    status: "new",
    task: "Записать аудиодиалог на 2 минуты и использовать 8 новых фраз.",
    attachments: "Vocabulary-airport.pdf"
  },
  {
    id: "hw-2",
    title: "Настоящее простое и продолженное время",
    lesson: "Грамматика",
    due: "27 мая, 18:00",
    status: "submitted",
    task: "Выполнить упражнения 1-12 и приложить фотографию тетради.",
    attachments: "Exercise-06.pdf"
  },
  {
    id: "hw-3",
    title: "Мои выходные",
    lesson: "Устная речь",
    due: "22 мая",
    status: "checked",
    grade: "5",
    task: "Подготовить устный рассказ.",
    attachments: ""
  }
];

export const messages = [
  { from: "Мария Петрова", text: "Анна, отличное произношение в прошлой работе.", time: "12:16", unread: true },
  { from: "Classroom", text: "Урок «Разговорная практика» начнется через 45 минут.", time: "15:15", unread: true },
  { from: "Мария Петрова", text: "Материалы к следующему занятию опубликованы.", time: "Вчера", unread: false }
];
