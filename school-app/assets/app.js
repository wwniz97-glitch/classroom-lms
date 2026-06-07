import { groups, homework, lessons, messages, navItems, profiles, students } from "./data.js?v=8";

const tokenKey = "classroom-session-token";
const viewKey = "classroom-view";
localStorage.removeItem(tokenKey);
let token = sessionStorage.getItem(tokenKey) || "";
const apiBase = (document.querySelector('meta[name="classroom-api-base"]')?.content || "").replace(/\/$/, "");
const invitationToken = new URLSearchParams(window.location.search).get("invite") || "";
const days = [
  { id: "mon", title: "Пн 25" },
  { id: "tue", title: "Вт 26" },
  { id: "wed", title: "Ср 27" },
  { id: "thu", title: "Чт 28" },
  { id: "fri", title: "Пт 29" }
];
const state = {
  signedIn: false,
  role: "student",
  profile: profiles.student,
  view: localStorage.getItem(viewKey) || "today",
  attendance: Object.fromEntries(students.map((student) => [student.id, student.attendance])),
  grades: Object.fromEntries(students.map((student) => [student.id, student.grade])),
  submissions: {},
  homework,
  lessons,
  groups,
  students,
  messages,
  materials: [],
  materialProgress: [],
  assessments: [],
  assessmentResults: {},
  accounts: [],
  allSubmissions: {},
  invitation: null,
  invitationLink: "",
  selectedGroupId: "",
  meeting: null
};

const content = document.querySelector("#content");
const pageTitle = document.querySelector("#pageTitle");
const navigation = document.querySelector("#navigation");
const mobileNavigation = document.querySelector("#mobileNavigation");
const authGate = document.querySelector("#authGate");
const loginForm = document.querySelector("#loginForm");
const loginError = document.querySelector("#loginError");
const regularLogin = document.querySelector("#regularLogin");
const loginBlock = document.querySelector("#loginBlock");
const signupBlock = document.querySelector("#signupBlock");
const loginTabButton = document.querySelector("#showLogin");
const signupTabButton = document.querySelector("#showSignup");
const inviteRegister = document.querySelector("#inviteRegister");
const inviteCourse = document.querySelector("#inviteCourse");
const registerForm = document.querySelector("#registerForm");
const registerError = document.querySelector("#registerError");
const loginCodeField = document.querySelector("#loginCodeField");
const loginDemoCode = document.querySelector("#loginDemoCode");
const loginSubmit = document.querySelector("#loginSubmit");
const signupForm = document.querySelector("#signupForm");
const signupError = document.querySelector("#signupError");
const signupCodeField = document.querySelector("#signupCodeField");
const signupDemoCode = document.querySelector("#signupDemoCode");
const signupSubmit = document.querySelector("#signupSubmit");
const registerCodeField = document.querySelector("#registerCodeField");
const registerDemoCode = document.querySelector("#registerDemoCode");
const registerSubmit = document.querySelector("#registerSubmit");
const meeting = document.querySelector("#meeting");
const meetingTitle = document.querySelector("#meetingTitle");
const meetingStage = document.querySelector(".meeting-stage");
const localVideo = document.querySelector("#localVideo");
const remoteVideo = document.querySelector("#remoteVideo");
const localPlaceholder = document.querySelector("#localPlaceholder");
const remotePlaceholder = document.querySelector("#remotePlaceholder");
const localInitials = document.querySelector("#localInitials");
const remoteInitials = document.querySelector("#remoteInitials");
const remoteName = document.querySelector("#remoteName");
const connectionState = document.querySelector("#connectionState");
const callInfoTitle = document.querySelector("#callInfoTitle");
const callInfoText = document.querySelector("#callInfoText");
const participantsList = document.querySelector("#participantsList");
const participantCount = document.querySelector("#participantCount");
const lessonChatList = document.querySelector("#lessonChatList");
const selfMicState = document.querySelector("#selfMicState");
const roomSettings = document.querySelector("#roomSettings");
const handButton = document.querySelector("#handButton");
let mediaStream = null;
let peerConnection = null;
let pollingTimer = null;
let signalCursor = 0;
let pendingCandidates = [];
let sharingScreen = false;
let roomTimer = null;
let activeRoom = null;
let mediaStarting = false;
let removedFromRoom = false;
let loginCodeRequested = false;
let signupCodeRequested = false;
let registerCodeRequested = false;
let authMode = "login";

async function api(path, options = {}) {
  const response = await fetch(`${apiBase}/api${path}`, {
    ...options,
    headers: {
      "Content-Type": "application/json",
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(options.headers || {})
    }
  });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(payload.error || "Ошибка сервера.");
  return payload;
}

function showLoginError(message = "") {
  loginError.textContent = message;
  loginError.hidden = !message;
}

function showRegisterError(message = "") {
  registerError.textContent = message;
  registerError.hidden = !message;
}

function showSignupError(message = "") {
  signupError.textContent = message;
  signupError.hidden = !message;
}

function setAuthMode(mode) {
  authMode = mode;
  loginBlock.hidden = mode !== "login";
  signupBlock.hidden = mode !== "signup";
  loginTabButton.classList.toggle("active", mode === "login");
  signupTabButton.classList.toggle("active", mode === "signup");
}

async function syncData() {
  const payload = await api("/state");
  Object.assign(state, payload, {
    signedIn: true,
    role: payload.profile.role
  });
  render();
}

function clean(value) {
  return String(value).replace(/[&<>"']/g, (char) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    "\"": "&quot;",
    "'": "&#39;"
  }[char]));
}

function icon(name) {
  const symbols = { home: "⌂", course: "▶", calendar: "▦", group: "◎", book: "▤", quiz: "✓", chart: "↗", message: "✉", settings: "⚙" };
  return `<span aria-hidden="true">${symbols[name]}</span>`;
}

function availableNav() {
  return navItems.filter((item) => !item.roles || item.roles.includes(state.role));
}

function renderNavigation() {
  const items = availableNav();
  const links = items.map((item) => `
    <button class="${state.view === item.id ? "selected" : ""}" data-view="${item.id}">
      ${icon(item.icon)}<strong>${item.title}</strong>
    </button>
  `).join("");
  const mobileSections = state.role === "teacher"
    ? ["today", "courses", "groups", "assessments", "management"]
    : ["today", "courses", "homework", "assessments", "progress"];
  const mobileItems = items.filter((item) => mobileSections.includes(item.id));
  navigation.innerHTML = links;
  mobileNavigation.innerHTML = mobileItems.map((item) => `
    <button class="${state.view === item.id ? "selected" : ""}" data-view="${item.id}">
      ${icon(item.icon)}<strong>${item.title}</strong>
    </button>
  `).join("");
  mobileNavigation.style.gridTemplateColumns = `repeat(${mobileItems.length}, 1fr)`;
}

function profileSetup() {
  const profile = state.profile || profiles[state.role];
  document.querySelector("#profileAvatar").textContent = profile.initials;
  document.querySelector("#profileName").textContent = profile.name;
  document.querySelector("#profileRole").textContent = profile.label;
}

function currentLesson() {
  return state.lessons.find((lesson) => lesson.live) || state.lessons[0];
}

function liveLessonCard(role) {
  const lesson = currentLesson();
  if (!lesson) {
    return `
      <article class="empty-lesson">
        <div>
          <p>Расписание</p>
          <h2>Ближайший урок еще не назначен</h2>
          <span>Преподаватель добавит занятие в вашу группу.</span>
        </div>
        <button class="secondary-button" data-view="schedule">Открыть календарь</button>
      </article>
    `;
  }
  return `
    <article class="live-lesson">
      <div class="live-main">
        <span class="live-pill ${lesson.started ? "ready" : "planned"}">${lesson.started ? "Можно подключиться" : "Запланированный урок"}</span>
        <p>${clean(lesson.subject)} · ${clean(lesson.group)}</p>
        <h2>${clean(lesson.title)}</h2>
        <span class="lesson-time">${lesson.time} - ${lesson.end} · ${lesson.students} учеников</span>
      </div>
      <div class="live-actions">
        ${role === "teacher"
          ? `<button class="primary-button" data-join="${lesson.id}">Начать урок</button>`
          : lesson.started
            ? `<button class="primary-button" data-join="${lesson.id}">Подключиться</button>`
            : `<button class="primary-button disabled" disabled>Ожидайте начала</button>`}
        <button class="secondary-button" data-view="schedule">Расписание</button>
      </div>
    </article>
  `;
}

function statsStudent() {
  const pending = state.homework.filter((task) => task.status !== "checked" && !state.submissions[task.id]).length;
  return `
    <div class="stat-row">
      <article><span>Посещаемость</span><strong>94%</strong><small>+2% за месяц</small></article>
      <article><span>Средняя оценка</span><strong>4.8</strong><small>12 работ проверено</small></article>
      <article><span>Задания</span><strong>${pending}</strong><small>нужно выполнить</small></article>
    </div>
  `;
}

function statsTeacher() {
  const present = Object.values(state.attendance).filter((value) => value === "present").length;
  const todayCount = state.lessons.filter((lesson) => lesson.day === "mon").length;
  return `
    <div class="stat-row">
      <article><span>Занятий сегодня</span><strong>${todayCount}</strong><small>${state.groups.length} группы онлайн</small></article>
      <article><span>На уроке</span><strong>${present}/${state.students.length}</strong><small>группа B1-07</small></article>
      <article><span>На проверку</span><strong>8</strong><small>домашних работ</small></article>
    </div>
  `;
}

function tasksList(role, compact = false) {
  const allTasks = state.homework;
  if (!allTasks.length) return `<p class="empty-state">Новых заданий пока нет.</p>`;
  return allTasks.slice(0, compact ? 3 : allTasks.length).map((task) => {
    const ownSubmission = state.submissions[task.id];
    const submitted = Boolean(ownSubmission) || task.status === "submitted";
    const checked = task.status === "checked";
    const sentWork = role === "teacher"
      ? Object.entries(state.allSubmissions || {}).filter(([, records]) => records[task.id]).map(([studentId, records]) => {
          const student = state.students.find((item) => item.id === studentId);
          const submission = records[task.id];
          const file = typeof submission === "object" && submission.file;
          return `<li><span>${clean(student?.name || "Ученик")}</span>${file ? `<button class="download-link" data-file="${file.id}" data-name="${clean(file.name)}">${clean(file.name)}</button>` : "<em>без файла</em>"}</li>`;
        }).join("")
      : "";
    return `
      <article class="task-row">
        <div class="task-status ${checked ? "done" : submitted ? "sent" : "pending"}"></div>
        <div class="task-copy">
          <strong>${clean(task.title)}</strong>
          <p>${clean(task.lesson)} · до ${clean(task.due)}</p>
          ${compact ? "" : `<span>${clean(task.task)}</span>${role === "teacher" && sentWork ? `<ul class="submission-files">${sentWork}</ul>` : ""}`}
        </div>
        ${
          role === "student" && !checked && !compact
            ? submitted
              ? `<span class="task-label">Сдано</span>`
              : `<form class="submission-form" data-submit-form="${task.id}">
                  <input type="file" name="attachment" accept=".pdf,.doc,.docx,.png,.jpg,.jpeg" required aria-label="Файл домашнего задания">
                  <textarea name="note" placeholder="Комментарий учителю"></textarea>
                  <button class="table-button" type="submit">Сдать работу</button>
                </form>`
            : role === "student" && !checked
              ? `<button class="table-button ${submitted ? "completed" : ""}" data-view="homework" ${submitted ? "disabled" : ""}>${submitted ? "Отправлено" : "Сдать"}</button>`
            : checked
              ? `<b class="grade-chip">${task.grade}</b>`
              : `<span class="task-label">${submitted ? "Сдано" : "Ожидает"}</span>`
        }
      </article>
    `;
  }).join("");
}

function lessonRows(role, items = state.lessons.filter((lesson) => lesson.day === "mon")) {
  if (!items.length) return `<p class="empty-state">Занятий пока нет.</p>`;
  return items.map((lesson) => `
    <article class="lesson-row">
      <time>${lesson.time}<small>${lesson.end}</small></time>
      <div>
        <strong>${clean(lesson.title)}</strong>
        <span>${clean(lesson.subject)} · ${clean(lesson.group)}</span>
      </div>
      ${role === "teacher" && lesson.live
        ? `<button class="table-button dark" data-join="${lesson.id}">Начать урок</button>`
        : role === "student" && lesson.started
          ? `<button class="table-button dark" data-join="${lesson.id}">Подключиться</button>`
          : `<span class="lesson-badge">Запланирован</span>`}
    </article>
  `).join("");
}

function attendanceTable() {
  return state.students.map((student) => `
    <div class="register-row">
      <strong>${clean(student.name)}</strong>
      <select data-attendance="${student.id}" aria-label="Посещаемость ${clean(student.name)}">
        <option value="present" ${state.attendance[student.id] === "present" ? "selected" : ""}>Присутствует</option>
        <option value="late" ${state.attendance[student.id] === "late" ? "selected" : ""}>Опоздал</option>
        <option value="absent" ${state.attendance[student.id] === "absent" ? "selected" : ""}>Отсутствует</option>
      </select>
      <select data-grade="${student.id}" aria-label="Оценка ${clean(student.name)}">
        <option value="">-</option>
        ${["5", "4", "3", "2"].map((grade) => `<option value="${grade}" ${state.grades[student.id] === grade ? "selected" : ""}>${grade}</option>`).join("")}
      </select>
    </div>
  `).join("");
}

function renderToday() {
  if (state.role === "student") {
    return `
      ${liveLessonCard("student")}
      ${statsStudent()}
      <div class="two-column">
        <section class="panel">
          <div class="panel-header"><h2>Ближайшие уроки</h2><button data-view="schedule">Все</button></div>
          ${lessonRows("student")}
        </section>
        <section class="panel">
          <div class="panel-header"><h2>Домашние задания</h2><button data-view="homework">Все</button></div>
          ${tasksList("student", true)}
        </section>
      </div>
    `;
  }
  return `
    ${liveLessonCard("teacher")}
    ${statsTeacher()}
    <div class="two-column teacher-grid">
      <section class="panel">
        <div class="panel-header"><h2>Журнал урока</h2><span>B1-07</span></div>
        <div class="register-head"><span>Ученик</span><span>Статус</span><span>Балл</span></div>
        ${attendanceTable()}
      </section>
      <section class="panel">
        <div class="panel-header"><h2>Сегодня</h2><button data-view="schedule">Все</button></div>
        ${lessonRows("teacher")}
      </section>
    </div>
  `;
}

function calendarLesson(lesson) {
  return `
    <div class="calendar-event ${lesson.started ? "live-event" : ""}">
      <time>${lesson.time} - ${lesson.end}</time>
      <strong>${clean(lesson.title)}</strong>
      <span>${clean(lesson.group)}</span>
    </div>
  `;
}

function lessonComposer() {
  return `
    <section class="composer panel lesson-composer">
      <div class="panel-header"><h2>Новое занятие</h2></div>
      <form id="lessonForm">
        <label>Тема<input name="title" required placeholder="Практика чтения"></label>
        <label>Группа
          <select name="group" required>
            ${state.groups.map((group) => `<option value="${clean(group.title)}">${clean(group.title)} · ${clean(group.course)}</option>`).join("")}
          </select>
        </label>
        <label>День
          <select name="day" required>
            ${days.map((day) => `<option value="${day.id}">${day.title}</option>`).join("")}
          </select>
        </label>
        <label>Начало<input name="time" type="time" required value="17:00"></label>
        <label>Окончание<input name="end" type="time" required value="18:00"></label>
        <button class="primary-button" type="submit">Добавить в расписание</button>
      </form>
    </section>
  `;
}

function renderSchedule() {
  return `
    <div class="view-head">
      <div><p class="view-kicker">${state.role === "teacher" ? "Расписание преподавателя" : "Мои занятия"}</p><h2>Неделя обучения</h2></div>
      <button class="secondary-button">Май 25 - 31</button>
    </div>
    <div class="${state.role === "teacher" ? "schedule-layout" : "calendar-layout"}">
      <section class="schedule-board">
        ${days.map((day, index) => {
          const entries = state.lessons.filter((lesson) => lesson.day === day.id);
          return `
            <article class="day-column ${index === 0 ? "current" : ""}">
              <h3>${day.title}</h3>
              ${entries.length ? entries.map(calendarLesson).join("") : `<p class="no-lessons">Нет занятий</p>`}
            </article>
          `;
        }).join("")}
      </section>
      ${state.role === "teacher" ? lessonComposer() : ""}
    </div>
  `;
}

function materialLabel(kind) {
  return { video: "Видеоурок", audio: "Аудиоурок", file: "Файл", link: "Ссылка" }[kind] || "Материал";
}

function materialCards() {
  if (!state.materials.length) {
    return `<p class="empty-state">Материалы курса пока не опубликованы.</p>`;
  }
  return state.materials.map((material) => {
    const viewed = state.role === "student" && state.materialProgress.includes(material.id);
    const openAction = material.file
      ? `<button class="secondary-button material-open" data-file="${material.file.id}" data-name="${clean(material.file.name)}">Открыть файл</button>`
      : `<a class="secondary-button material-open" href="${clean(material.url)}" target="_blank" rel="noopener">Открыть материал</a>`;
    return `
      <article class="material-card">
        <header><span class="material-kind ${material.kind}">${materialLabel(material.kind)}</span><small>${clean(material.group)}</small></header>
        <h3>${clean(material.title)}</h3>
        <p>${clean(material.description || "Материал к занятию")}</p>
        <footer>
          ${openAction}
          ${state.role === "student"
            ? `<button class="table-button ${viewed ? "completed" : ""}" data-material-complete="${material.id}" ${viewed ? "disabled" : ""}>${viewed ? "Изучено" : "Отметить просмотр"}</button>`
            : `<span class="material-author">${clean(material.author || "Преподаватель")}</span>`}
        </footer>
      </article>
    `;
  }).join("");
}

function renderCourses() {
  const teacherComposer = `
    <section class="composer panel material-composer">
      <div class="panel-header"><h2>Новый материал</h2></div>
      <form id="materialForm">
        <label>Название<input name="title" required placeholder="Разбор произношения"></label>
        <label>Группа
          <select name="group" required>
            ${state.groups.map((group) => `<option value="${clean(group.title)}">${clean(group.title)} · ${clean(group.course)}</option>`).join("")}
          </select>
        </label>
        <label>Формат
          <select name="kind"><option value="video">Видео</option><option value="audio">Аудио</option><option value="file">Файл</option><option value="link">Ссылка</option></select>
        </label>
        <label>Ссылка<input name="url" type="url" placeholder="https://..."></label>
        <label class="full">Описание<textarea name="description" placeholder="Что изучить и к какому уроку подготовиться"></textarea></label>
        <label class="full">Или загрузить файл<input name="attachment" type="file" accept="video/*,audio/*,.pdf,.doc,.docx,.png,.jpg,.jpeg"></label>
        <button class="primary-button" type="submit">Опубликовать материал</button>
      </form>
    </section>
  `;
  const groupName = state.groups[0]?.course || "Мои курсы";
  return `
    <div class="view-head"><div><p class="view-kicker">${state.role === "teacher" ? "Учебный контент" : "Мои курсы"}</p><h2>${clean(groupName)}</h2></div></div>
    <div class="course-layout">
      <section class="panel material-library">
        <div class="panel-header"><h2>${state.role === "teacher" ? "Опубликованные материалы" : "Уроки и материалы"}</h2><span>${state.materials.length}</span></div>
        <div class="material-grid">${materialCards()}</div>
      </section>
      ${state.role === "teacher" ? teacherComposer : ""}
    </div>
  `;
}

function renderGroups() {
  const activeGroup = state.groups.find((group) => group.id === state.selectedGroupId) || state.groups[0];
  state.selectedGroupId = activeGroup.id;
  const members = activeGroup.studentIds
    .map((id) => state.students.find((student) => student.id === id))
    .filter(Boolean);
  return `
    <div class="view-head"><div><p class="view-kicker">Организация обучения</p><h2>Учебные группы</h2></div></div>
    <section class="group-cards">
      ${state.groups.map((group) => `
        <button class="group-card ${group.id === activeGroup.id ? "active" : ""}" data-group="${group.id}">
          <p>${clean(group.course)}</p>
          <h3>${clean(group.title)}</h3>
          <span>${group.studentIds.length} учеников · ${clean(group.schedule)}</span>
        </button>
      `).join("")}
    </section>
    <div class="groups-layout">
      <section class="panel roster">
        <div class="panel-header"><h2>${activeGroup.title}</h2><span>${members.length} учеников</span></div>
        ${members.map((student) => `<div class="roster-row"><strong>${clean(student.name)}</strong><small>${clean(student.phone || "Телефон не указан")}</small><span>${state.attendance[student.id] === "absent" ? "Есть пропуск" : "Активен"}</span></div>`).join("")}
        <form id="addByPhoneForm" class="invite-form">
          <h3>Добавить зарегистрированного ученика</h3>
          <p style="font-size:0.85em;color:#666;margin:0 0 8px">Если ученик уже создал аккаунт — введите его номер телефона.</p>
          <input type="hidden" name="groupId" value="${activeGroup.id}">
          <label>Телефон ученика
            <input name="phone" type="tel" required placeholder="+7 999 000-00-00">
          </label>
          <p class="login-error" id="addByPhoneError" role="alert" hidden></p>
          <p class="demo-code" id="addByPhoneSuccess" hidden></p>
          <button class="primary-button" type="submit">Добавить в группу</button>
        </form>
        <form id="inviteForm" class="invite-form">
          <h3>Пригласить нового ученика</h3>
          <p style="font-size:0.85em;color:#666;margin:0 0 8px">Пришлёт ссылку — ученик зарегистрируется и попадёт в группу.</p>
          <label>Группа
            <select name="groupId" required>
              ${state.groups.map((group) => `<option value="${group.id}" ${group.id === activeGroup.id ? "selected" : ""}>${clean(group.title)} · ${clean(group.course)}</option>`).join("")}
            </select>
          </label>
          <label>Телефон ученика или родителя
            <input name="phone" type="tel" required placeholder="+7 999 000-00-00">
          </label>
          <button class="secondary-button" type="submit">Создать приглашение</button>
        </form>
        ${state.invitationLink ? `
          <div class="invite-link">
            <span>Ссылка готова</span>
            <input value="${clean(state.invitationLink)}" readonly aria-label="Ссылка приглашения">
          </div>
        ` : ""}
      </section>
      <section class="composer panel">
        <div class="panel-header"><h2>Создать группу</h2></div>
        <form id="groupForm">
          <label>Название<input name="title" required placeholder="B2-01"></label>
          <label>Курс<input name="course" required placeholder="Английский B2"></label>
          <label class="full">Расписание<input name="schedule" required placeholder="Вт, Чт · 19:00"></label>
          <button class="primary-button" type="submit">Создать группу</button>
        </form>
      </section>
    </div>
  `;
}

function renderHomework() {
  const teacherComposer = `
    <section class="composer panel">
      <div class="panel-header"><h2>Новое задание</h2></div>
      <form id="homeworkForm">
        <label>Название<input name="title" required placeholder="Например, Аудиодиалог"></label>
        <label>Срок<input name="due" required placeholder="28 мая, 20:00"></label>
        <label>Группа
          <select name="group" required>
            ${state.groups.map((group) => `<option value="${clean(group.title)}">${clean(group.title)} · ${clean(group.course)}</option>`).join("")}
          </select>
        </label>
        <label class="full">Задание<textarea name="task" required placeholder="Что нужно выполнить ученикам"></textarea></label>
        <button class="primary-button" type="submit">Опубликовать</button>
      </form>
    </section>
  `;
  return `
    <div class="view-head"><div><p class="view-kicker">Английский B1</p><h2>Домашние задания</h2></div></div>
    <div class="homework-layout">
      <section class="panel task-panel">
        <div class="panel-header"><h2>${state.role === "teacher" ? "Выданные задания" : "Мои задания"}</h2></div>
        ${tasksList(state.role)}
      </section>
      ${state.role === "teacher" ? teacherComposer : `
        <section class="panel summary-panel">
          <h2>Выполнение</h2>
          <strong>14 / 16</strong>
          <p>заданий сдано вовремя</p>
          <div class="progress-track"><span></span></div>
        </section>
      `}
    </div>
  `;
}

function renderProgress() {
  if (state.role === "teacher") {
    return `
      <div class="view-head"><div><p class="view-kicker">Группа B1-07</p><h2>Успеваемость</h2></div></div>
      <section class="panel progress-table">
        <div class="progress-head"><span>Ученик</span><span>Посещаемость</span><span>Последняя оценка</span></div>
        ${state.students.map((student, index) => `
          <div><strong>${clean(student.name)}</strong><span>${[94, 86, 98, 71, 92, 100][index] || 100}%</span><b>${state.grades[student.id] || "-"}</b></div>
        `).join("")}
      </section>
    `;
  }
  return `
    <div class="view-head"><div><p class="view-kicker">Результаты</p><h2>Мой прогресс</h2></div></div>
    ${statsStudent()}
    <section class="panel grade-history">
      <div class="panel-header"><h2>Последние оценки</h2></div>
      <div><strong>Разговорная практика</strong><span>20 мая</span><b>5</b></div>
      <div><strong>Лексика: путешествия</strong><span>18 мая</span><b>5</b></div>
      <div><strong>Практика аудирования</strong><span>15 мая</span><b>4</b></div>
    </section>
  `;
}

function questionBuilderRow(index) {
  return `
    <fieldset class="question-builder" data-question="${index}">
      <legend>Вопрос ${index + 1}</legend>
      <label class="full">Формулировка<input name="question-${index}" required placeholder="Введите вопрос"></label>
      <label>Тип ответа
        <select name="type-${index}">
          <option value="single">Один вариант</option>
          <option value="multiple">Несколько вариантов</option>
          <option value="text">Текстовый ответ</option>
          <option value="file">Загрузка файла</option>
        </select>
      </label>
      <label>Баллы<input name="points-${index}" type="number" min="1" value="1" required></label>
      ${[0, 1, 2, 3].map((option) => `<label>Ответ ${option + 1}<input name="option-${index}-${option}" placeholder="Вариант ответа"></label>`).join("")}
      <div class="correct-answers full">
        <span>Правильные варианты для автоматической проверки</span>
        ${[0, 1, 2, 3].map((option) => `<label><input type="checkbox" name="correct-${index}" value="${option}"> Ответ ${option + 1}</label>`).join("")}
      </div>
      <label class="full">Правильный текстовый ответ<input name="text-answer-${index}" placeholder="Для текстового вопроса, без учета регистра"></label>
    </fieldset>
  `;
}

function assessmentCard(assessment) {
  const result = assessment.result;
  const resultText = result
    ? `<p class="test-result">${result.pendingReview ? "Отправлено на проверку преподавателю. Предварительный балл:" : "Итоговый результат:"} <strong>${result.score} / ${result.total}</strong></p>${result.comment ? `<p class="review-comment"><strong>Комментарий преподавателя:</strong> ${clean(result.comment)}</p>` : ""}`
    : "";
  if (state.role === "student") {
    return `
      <article class="assessment-card">
        <header><span>${assessment.kind === "exam" ? "Экзамен" : "Викторина"}</span><h3>${clean(assessment.title)}</h3><small>${assessment.totalPoints} баллов · ${assessment.questions.length} вопросов</small></header>
        ${resultText}
        <form class="assessment-run" data-assessment="${assessment.id}">
          ${assessment.questions.map((question, index) => `
            <fieldset>
              <legend>${index + 1}. ${clean(question.text)} <small>${question.points} б.</small></legend>
              ${question.type === "text"
                ? `<label>Ответ<input type="text" name="answer-${index}" value="${clean(result?.answers?.[index] || "")}" ${result ? "disabled" : ""} required></label>`
                : question.type === "file"
                  ? `<label>Файл ответа<input type="file" name="answer-${index}" accept=".pdf,.doc,.docx,.png,.jpg,.jpeg" ${result ? "disabled" : ""} required></label>`
                  : question.options.map((answer, option) => {
                      const selectedValues = Array.isArray(result?.answers?.[index]) ? result.answers[index] : [result?.answers?.[index]];
                      const selected = selectedValues.includes(option);
                      const correct = result && question.correct.includes(option);
                      const inputType = question.type === "multiple" ? "checkbox" : "radio";
                      return `<label class="${correct ? "answer-correct" : selected && result ? "answer-wrong" : ""}"><input type="${inputType}" name="answer-${index}" value="${option}" ${selected ? "checked" : ""} ${result ? "disabled" : ""} required>${clean(answer)}</label>`;
                    }).join("")}
            </fieldset>
          `).join("")}
          ${result ? "" : `<button class="primary-button" type="submit">Завершить</button>`}
        </form>
      </article>
    `;
  }
  const submissions = Object.entries(state.assessmentResults || {})
    .map(([studentId, results]) => ({ student: state.students.find((item) => item.id === studentId), result: results[assessment.id] }))
    .filter((entry) => entry.result);
  return `
    <article class="assessment-summary">
      <span>${assessment.kind === "exam" ? "Экзамен" : "Викторина"}</span>
      <strong>${clean(assessment.title)}</strong>
      <small>${clean(assessment.group)} · ${assessment.questions.length} вопросов · ${assessment.totalPoints} баллов${assessment.timeLimit ? ` · ${assessment.timeLimit} мин.` : ""}</small>
      ${submissions.length ? `<div class="assessment-submissions">${submissions.map(({ student, result }) => {
        const files = result.answers.flatMap((answer) => answer?.file ? [answer.file] : []);
        return `
          <div class="submission-review">
            <header><strong>${clean(student?.name || "Ученик")}</strong><small>${result.pendingReview ? `Предварительно ${result.autoScore ?? result.score} / ${result.total}` : `Проверено: ${result.score} / ${result.total}`}</small></header>
            ${files.map((file) => `<button class="download-link" data-file="${file.id}" data-name="${clean(file.name)}">${clean(file.name)}</button>`).join("")}
            ${result.comment ? `<p>${clean(result.comment)}</p>` : ""}
            <form class="review-form" data-review="${assessment.id}" data-student="${student?.id || ""}">
              <label>Итоговый балл<input type="number" name="score" min="0" max="${assessment.totalPoints}" value="${result.score}" required></label>
              <label>Комментарий<input name="comment" maxlength="1000" value="${clean(result.comment || "")}" placeholder="Что получилось и что доработать"></label>
              <button class="secondary-button" type="submit">${result.pendingReview ? "Проверить" : "Обновить оценку"}</button>
            </form>
          </div>`;
      }).join("")}</div>` : ""}
    </article>
  `;
}

function renderAssessments() {
  const teacherComposer = `
    <section class="composer panel test-composer">
      <div class="panel-header"><h2>Новая проверка</h2></div>
      <form id="assessmentForm">
        <label>Формат
          <select name="kind"><option value="quiz">Викторина</option><option value="exam">Экзамен</option></select>
        </label>
        <label>Название<input name="title" required placeholder="Итоговая работа по модулю 4"></label>
        <label>Группа
          <select name="group">${state.groups.map((group) => `<option value="${clean(group.title)}">${clean(group.title)}</option>`).join("")}</select>
        </label>
        <label>Ограничение времени, мин.<input name="timeLimit" type="number" min="0" value="0" placeholder="0 - без ограничения"></label>
        <div class="question-list full" id="questionList">${questionBuilderRow(0)}</div>
        <button class="secondary-button" id="addQuestion" type="button">Добавить вопрос</button>
        <button class="primary-button" type="submit">Опубликовать</button>
      </form>
    </section>
  `;
  return `
    <div class="view-head"><div><p class="view-kicker">Проверка знаний</p><h2>Викторины и экзамены</h2></div></div>
    <div class="assessment-layout">
      <section class="panel assessment-list">
        <div class="panel-header"><h2>${state.role === "teacher" ? "Опубликовано" : "Доступные работы"}</h2></div>
        ${state.assessments.length ? state.assessments.map(assessmentCard).join("") : `<p class="empty-state">Проверочных работ пока нет.</p>`}
      </section>
      ${state.role === "teacher" ? teacherComposer : ""}
    </div>
  `;
}

function renderMessages() {
  return `
    <div class="view-head"><div><p class="view-kicker">Общение</p><h2>${state.role === "student" ? "Вопросы учителю" : "Вопросы учеников"}</h2></div></div>
    <section class="composer panel question-compose">
      <form id="questionForm">
        <label class="full">${state.role === "student" ? "Вопрос учителю" : "Ответ группе"}
          <textarea name="text" required placeholder="${state.role === "student" ? "Задайте вопрос о задании или уроке" : "Напишите ответ ученикам"}"></textarea>
        </label>
        <button class="primary-button" type="submit">Отправить</button>
      </form>
    </section>
    <section class="panel message-list">
      ${state.messages.map((message) => `
        <article class="${message.unread ? "unread" : ""}">
          <div class="message-avatar">${message.from.slice(0, 1)}</div>
          <div><strong>${message.from}</strong><p>${message.text}</p></div>
          <time>${message.time}</time>
        </article>
      `).join("")}
    </section>
  `;
}

function renderManagement() {
  const accounts = state.accounts || [];
  const registeredStudents = accounts.filter((account) => account.role === "student");
  return `
    <div class="view-head"><div><p class="view-kicker">Администрирование</p><h2>Ученики и группы</h2></div></div>
    <section class="management-stats">
      <article class="panel"><span>Аккаунты учеников</span><strong>${registeredStudents.length}</strong></article>
      <article class="panel"><span>Группы</span><strong>${state.groups.length}</strong></article>
      <article class="panel"><span>Уроки</span><strong>${state.lessons.length}</strong></article>
    </section>
    <div class="management-layout">
      <section class="panel account-list">
        <div class="panel-header"><h2>Зарегистрированные аккаунты</h2></div>
        ${registeredStudents.length ? registeredStudents.map((account) => {
          const memberGroups = state.groups.filter((group) => group.studentIds.includes(account.id)).map((group) => group.title).join(", ") || "Без группы";
          return `<article class="account-row"><div><strong>${clean(account.name)}</strong><small>${clean(account.phone || "Телефон не указан")}${account.birthDate ? ` · ${clean(account.birthDate)}` : ""}</small></div><span>${clean(memberGroups)}</span></article>`;
        }).join("") : `<p class="empty-state">Зарегистрированных учеников пока нет.</p>`}
      </section>
      <section class="panel management-groups">
        <div class="panel-header"><h2>Состав групп</h2></div>
        ${state.groups.map((group) => `<article><strong>${clean(group.title)}</strong><small>${clean(group.course)} · ${group.studentIds.length} учеников</small></article>`).join("")}
        <button class="secondary-button" data-view="groups">Перейти к приглашениям</button>
      </section>
    </div>
  `;
}

function render() {
  if (state.role === "student" && ["groups", "management"].includes(state.view)) state.view = "today";
  const titles = { today: "Сегодня", courses: "Курсы", schedule: "Расписание", groups: "Группы", homework: "Домашнее задание", assessments: "Тесты и экзамены", progress: "Успеваемость", messages: "Сообщения", management: "Управление" };
  pageTitle.textContent = titles[state.view];
  renderNavigation();
  profileSetup();
  authGate.hidden = state.signedIn;
  if (!state.signedIn && state.invitation) {
    regularLogin.hidden = true;
    inviteRegister.hidden = false;
    inviteCourse.innerHTML = `<strong>${clean(state.invitation.group.title)}</strong><span>${clean(state.invitation.group.course)}</span>`;
    registerForm.querySelector('input[name="phone"]').value = state.invitation.phone || "";
  } else if (!state.signedIn) {
    regularLogin.hidden = false;
    inviteRegister.hidden = true;
    setAuthMode(authMode);
  }
  const views = { today: renderToday, courses: renderCourses, schedule: renderSchedule, groups: renderGroups, homework: renderHomework, assessments: renderAssessments, progress: renderProgress, messages: renderMessages, management: renderManagement };
  content.innerHTML = views[state.view]();
}

function updateConnectionStatus(label, description) {
  connectionState.textContent = label;
  callInfoTitle.textContent = label;
  callInfoText.textContent = description;
}

function setMicControl(enabled) {
  const button = document.querySelector("#micButton");
  button.classList.toggle("active", enabled);
  button.classList.toggle("muted", !enabled);
  button.setAttribute("aria-pressed", String(enabled));
  button.setAttribute("aria-label", enabled ? "Выключить микрофон" : "Включить микрофон");
  selfMicState.textContent = enabled ? "Микрофон включен" : "Микрофон выключен";
}

function setCameraControl(enabled) {
  const button = document.querySelector("#cameraButton");
  button.classList.toggle("active", enabled);
  button.setAttribute("aria-pressed", String(enabled));
  button.setAttribute("aria-label", enabled ? "Выключить камеру" : "Включить камеру");
}

function updateMeetingLayout(room) {
  if (state.role !== "teacher") {
    meetingStage.classList.remove("teacher-solo");
    return;
  }
  const hasSpeaker = room.participants.some((person) => (
    person.role === "student"
    && person.admitted
    && person.canMic
    && !person.removed
  ));
  meetingStage.classList.toggle("teacher-solo", !hasSpeaker);
}

function displayRoom(room) {
  activeRoom = room;
  updateMeetingLayout(room);
  participantCount.textContent = String(room.participants.length);
  if (state.role === "teacher") {
    roomSettings.hidden = false;
    roomSettings.elements.admission.checked = room.settings.admission === "approve";
    roomSettings.elements.muteStudentsOnJoin.checked = room.settings.muteStudentsOnJoin;
    roomSettings.elements.cameraOffOnJoin.checked = room.settings.cameraOffOnJoin;
  }
  participantsList.innerHTML = room.participants.length
    ? room.participants.map((person) => `
        <div class="participant ${person.admitted ? "" : "waiting"}">
          <span>${clean(person.initials)}</span>
          <strong>${clean(person.name)} ${person.handRaised ? `<b class="raised-hand">Рука</b>` : ""}</strong>
          <small>${person.role === "teacher" ? "Преподаватель" : person.admitted ? `${person.muted ? "Микрофон выключен" : "Микрофон включен"} · ${person.cameraOff ? "Камера выключена" : "Камера включена"}` : "Ожидает допуска"}</small>
          ${state.role === "teacher" && person.role === "student" ? `
            <div class="participant-actions">
              ${person.admitted ? "" : `<button data-member="${person.id}" data-room-action="admit">Допустить</button>`}
              <button data-member="${person.id}" data-room-action="${person.canMic ? "mute" : "allowMic"}">${person.canMic ? "Выключить звук" : person.micRequested ? "Дать слово" : "Разрешить звук"}</button>
              <button data-member="${person.id}" data-room-action="${person.canCamera ? "cameraOff" : "allowCamera"}">${person.canCamera ? "Выключить видео" : "Разрешить камеру"}</button>
              <button class="danger" data-member="${person.id}" data-room-action="remove">Удалить</button>
            </div>
          ` : ""}
        </div>
      `).join("")
    : `<p>Пока никого нет</p>`;
  lessonChatList.innerHTML = room.messages.length
    ? room.messages.map((message) => `<article class="${message.userId === state.profile.id ? "mine" : ""}"><strong>${clean(message.from)}</strong><p>${clean(message.text)}</p><time>${clean(message.time)}</time></article>`).join("")
    : `<p class="chat-empty">Сообщений пока нет</p>`;
  lessonChatList.scrollTop = lessonChatList.scrollHeight;
}

function applyRoomDirectives(room) {
  const self = room.self;
  if (state.role !== "student" || !self) return;
  handButton.hidden = false;
  handButton.classList.toggle("active", self.handRaised);
  handButton.setAttribute("aria-pressed", String(self.handRaised));
  if (self.removed) {
    removedFromRoom = true;
    mediaStream?.getTracks().forEach((track) => {
      track.enabled = false;
    });
    setMicControl(false);
    setCameraControl(false);
    updateConnectionStatus("Вы удалены из урока", "Подключение закрыто преподавателем.");
    return;
  }
  if (!self.admitted) {
    updateConnectionStatus("Ожидайте допуска", "Преподаватель увидит ваш запрос и допустит вас на урок.");
    return;
  }
  const audioTrack = mediaStream?.getAudioTracks()[0];
  const videoTrack = mediaStream?.getVideoTracks()[0];
  if (audioTrack && (!self.canMic || self.muted)) {
    audioTrack.enabled = false;
    setMicControl(false);
  }
  if (videoTrack && (!self.canCamera || self.cameraOff)) {
    videoTrack.enabled = false;
    setCameraControl(false);
  }
  const microphoneLabel = document.querySelector("#micButton span:last-child");
  if (microphoneLabel && !self.canMic) {
    microphoneLabel.textContent = self.micRequested ? "Запрошено" : "Попросить слово";
  } else if (microphoneLabel) {
    microphoneLabel.textContent = "Микрофон";
  }
}

async function refreshRoom() {
  if (!state.meeting || removedFromRoom) return;
  try {
    await api("/video/presence", {
      method: "POST",
      body: JSON.stringify({
        lessonId: state.meeting,
        action: "ping",
        muted: !(mediaStream?.getAudioTracks()[0]?.enabled),
        cameraOff: !(mediaStream?.getVideoTracks()[0]?.enabled)
      })
    });
    const room = await api(`/video/room?lessonId=${encodeURIComponent(state.meeting)}`);
    displayRoom(room);
    applyRoomDirectives(room);
    if (state.role === "student" && room.self?.admitted && !peerConnection && !mediaStarting) {
      await connectMedia(room);
    }
  } catch (error) {
    updateConnectionStatus("Урок недоступен", error.message);
  }
}

async function sendSignal(payload) {
  await api("/video/signals", {
    method: "POST",
    body: JSON.stringify({ lessonId: state.meeting, payload })
  });
}

async function receiveSignals() {
  if (!state.meeting || !peerConnection) return;
  try {
    const response = await api(`/video/signals?lessonId=${encodeURIComponent(state.meeting)}&after=${signalCursor}`);
    for (const event of response.events) {
      signalCursor = Math.max(signalCursor, event.sequence);
      const payload = event.payload;
      if (payload.type === "offer" && state.role === "student") {
        await peerConnection.setRemoteDescription(payload.description);
        const answer = await peerConnection.createAnswer();
        await peerConnection.setLocalDescription(answer);
        await sendSignal({ type: "answer", description: peerConnection.localDescription });
        await addPendingCandidates();
      } else if (payload.type === "answer" && state.role === "teacher") {
        await peerConnection.setRemoteDescription(payload.description);
        await addPendingCandidates();
      } else if (payload.type === "candidate") {
        if (peerConnection.remoteDescription) await peerConnection.addIceCandidate(payload.candidate);
        else pendingCandidates.push(payload.candidate);
      }
    }
  } catch (error) {
    updateConnectionStatus("Нет связи", error.message);
  }
}

async function addPendingCandidates() {
  while (pendingCandidates.length) {
    await peerConnection.addIceCandidate(pendingCandidates.shift());
  }
}

async function connectMedia(room) {
  if (mediaStarting || peerConnection) return;
  mediaStarting = true;
  updateConnectionStatus("Запрос доступа", "Разрешите камеру и микрофон в браузере.");
  mediaStream = new MediaStream();
  let hasMicrophone = false;
  let hasCamera = false;
  try {
    const audioStream = await navigator.mediaDevices.getUserMedia({ audio: true, video: false });
    audioStream.getAudioTracks().forEach((track) => mediaStream.addTrack(track));
    hasMicrophone = true;
  } catch {
    updateConnectionStatus("Микрофон недоступен", "Разрешите микрофон в настройках браузера и подключитесь снова.");
  }
  try {
    const videoStream = await navigator.mediaDevices.getUserMedia({ audio: false, video: true });
    videoStream.getVideoTracks().forEach((track) => mediaStream.addTrack(track));
    hasCamera = true;
  } catch {
    localInitials.textContent = state.profile.initials;
  }
  if (state.role === "student") {
    const self = room.self;
    const audioTrack = mediaStream.getAudioTracks()[0];
    const videoTrack = mediaStream.getVideoTracks()[0];
    if (audioTrack) audioTrack.enabled = Boolean(self?.canMic && !self?.muted);
    if (videoTrack) videoTrack.enabled = Boolean(self?.canCamera && !self?.cameraOff);
  }
  if (hasCamera) {
    localVideo.srcObject = mediaStream;
    localPlaceholder.classList.add("hidden");
  }
  setMicControl(Boolean(mediaStream.getAudioTracks()[0]?.enabled));
  setCameraControl(Boolean(mediaStream.getVideoTracks()[0]?.enabled));
  peerConnection = new RTCPeerConnection({
    iceServers: [
      { urls: "stun:stun.l.google.com:19302" },
      { urls: "stun:stun1.l.google.com:19302" },
      {
        urls: "turn:openrelay.metered.ca:80",
        username: "openrelayproject",
        credential: "openrelayproject"
      },
      {
        urls: "turn:openrelay.metered.ca:443",
        username: "openrelayproject",
        credential: "openrelayproject"
      },
      {
        urls: "turn:openrelay.metered.ca:443?transport=tcp",
        username: "openrelayproject",
        credential: "openrelayproject"
      }
    ]
  });
  mediaStream.getTracks().forEach((track) => peerConnection.addTrack(track, mediaStream));
  peerConnection.addEventListener("track", (event) => {
    remoteVideo.srcObject = event.streams[0];
    remotePlaceholder.classList.add("hidden");
  });
  peerConnection.addEventListener("connectionstatechange", () => {
    if (peerConnection.connectionState === "connected") {
      updateConnectionStatus("На связи", "Видео и звук передаются участникам урока.");
    }
    if (["failed", "disconnected"].includes(peerConnection.connectionState)) {
      updateConnectionStatus("Связь прервана", "Переподключитесь к уроку.");
    }
  });
  peerConnection.addEventListener("icecandidate", (event) => {
    if (event.candidate) sendSignal({ type: "candidate", candidate: event.candidate });
  });
  if (state.role === "teacher") {
    peerConnection.createDataChannel("classroom");
    const offer = await peerConnection.createOffer();
    await peerConnection.setLocalDescription(offer);
    await sendSignal({ type: "offer", description: peerConnection.localDescription });
    updateConnectionStatus("Урок начат", hasMicrophone
      ? "Микрофон включен. Когда ученику дадут слово, его экран появится рядом."
      : "Подключение создано без микрофона. Разрешите доступ и войдите заново.");
  } else {
    updateConnectionStatus("Вы на уроке", hasMicrophone
      ? "Микрофон выключен до разрешения преподавателя."
      : "Микрофон не разрешен в настройках браузера.");
  }
  pollingTimer = window.setInterval(receiveSignals, 750);
  await receiveSignals();
  mediaStarting = false;
}

async function startVideoCall() {
  const otherProfile = state.role === "teacher" ? profiles.student : profiles.teacher;
  localInitials.textContent = state.profile.initials;
  remoteInitials.textContent = otherProfile.initials;
  remoteName.textContent = otherProfile.name;
  signalCursor = 0;
  pendingCandidates = [];
  removedFromRoom = false;
  roomSettings.hidden = state.role !== "teacher";
  handButton.hidden = state.role !== "student";
  if (state.role === "teacher") {
    await api("/video/reset", {
      method: "POST",
      body: JSON.stringify({ lessonId: state.meeting })
    });
  }
  await api("/video/presence", {
    method: "POST",
    body: JSON.stringify({ lessonId: state.meeting, action: "join", muted: state.role === "student", cameraOff: state.role === "student" })
  });
  const room = await api(`/video/room?lessonId=${encodeURIComponent(state.meeting)}`);
  displayRoom(room);
  applyRoomDirectives(room);
  roomTimer = window.setInterval(refreshRoom, 3000);
  if (state.role === "teacher" || room.self?.admitted) {
    await connectMedia(room);
  }
}

async function openMeeting(lessonId) {
  const lesson = state.lessons.find((item) => item.id === lessonId);
  if (!lesson) return;
  state.meeting = lessonId;
  meetingTitle.textContent = lesson.title;
  meeting.hidden = false;
  document.body.classList.add("in-meeting");
  await startVideoCall();
}

function closeMeeting() {
  window.clearInterval(pollingTimer);
  window.clearInterval(roomTimer);
  pollingTimer = null;
  roomTimer = null;
  if (state.meeting) {
    api("/video/presence", {
      method: "POST",
      body: JSON.stringify({ lessonId: state.meeting, action: "leave" })
    }).catch(() => {});
  }
  peerConnection?.close();
  peerConnection = null;
  mediaStream?.getTracks().forEach((track) => track.stop());
  mediaStream = null;
  localVideo.srcObject = null;
  remoteVideo.srcObject = null;
  localPlaceholder.classList.remove("hidden");
  remotePlaceholder.classList.remove("hidden");
  meetingStage.classList.remove("teacher-solo");
  sharingScreen = false;
  activeRoom = null;
  mediaStarting = false;
  removedFromRoom = false;
  roomSettings.hidden = true;
  handButton.hidden = true;
  participantsList.innerHTML = "";
  lessonChatList.innerHTML = "";
  setMicControl(true);
  setCameraControl(true);
  state.meeting = null;
  meeting.hidden = true;
  document.body.classList.remove("in-meeting");
}

function setView(view) {
  state.view = view;
  localStorage.setItem(viewKey, view);
  render();
  window.scrollTo({ top: 0, behavior: "auto" });
}

function filePayload(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.addEventListener("load", () => resolve({
      name: file.name,
      type: file.type,
      data: String(reader.result).split(",")[1] || ""
    }));
    reader.addEventListener("error", reject);
    reader.readAsDataURL(file);
  });
}

document.addEventListener("click", (event) => {
  const viewButton = event.target.closest("[data-view]");
  const groupButton = event.target.closest("[data-group]");
  const joinButton = event.target.closest("[data-join]");
  const submitButton = event.target.closest("[data-submit]");
  const materialCompleteButton = event.target.closest("[data-material-complete]");

  if (viewButton) setView(viewButton.dataset.view);
  if (groupButton) {
    state.selectedGroupId = groupButton.dataset.group;
    state.invitationLink = "";
    render();
  }
  if (joinButton) openMeeting(joinButton.dataset.join);
  if (submitButton) {
    api(`/homework/${submitButton.dataset.submit}/submit`, { method: "POST", body: "{}" })
      .then(syncData)
      .catch((error) => window.alert(error.message));
  }
  if (materialCompleteButton) {
    api(`/materials/${materialCompleteButton.dataset.materialComplete}/complete`, { method: "POST", body: "{}" })
      .then(syncData)
      .catch((error) => window.alert(error.message));
  }
  if (event.target.closest("#addQuestion")) {
    const list = document.querySelector("#questionList");
    const index = list.querySelectorAll(".question-builder").length;
    list.insertAdjacentHTML("beforeend", questionBuilderRow(index));
  }
  const downloadButton = event.target.closest("[data-file]");
  if (downloadButton) {
    fetch(`/api/files/${downloadButton.dataset.file}`, {
      headers: { Authorization: `Bearer ${token}` }
    }).then((response) => response.blob()).then((blob) => {
      const link = document.createElement("a");
      link.href = URL.createObjectURL(blob);
      link.download = downloadButton.dataset.name;
      link.click();
      URL.revokeObjectURL(link.href);
    });
  }
});

content.addEventListener("change", async (event) => {
  if (event.target.dataset.attendance) {
    await api(`/students/${event.target.dataset.attendance}/record`, {
      method: "PATCH",
      body: JSON.stringify({ attendance: event.target.value })
    });
    await syncData();
  }
  if (event.target.dataset.grade) {
    await api(`/students/${event.target.dataset.grade}/record`, {
      method: "PATCH",
      body: JSON.stringify({ grade: event.target.value })
    });
    await syncData();
  }
});

content.addEventListener("submit", async (event) => {
  event.preventDefault();
  const values = new FormData(event.target);
  if (event.target.dataset.review) {
    await api(`/assessments/${event.target.dataset.review}/review`, {
      method: "POST",
      body: JSON.stringify({
        studentId: event.target.dataset.student,
        score: Number(values.get("score")),
        comment: values.get("comment")
      })
    });
    await syncData();
    return;
  }
  if (event.target.dataset.submitForm) {
    const file = values.get("attachment");
    await api(`/homework/${event.target.dataset.submitForm}/submit`, {
      method: "POST",
      body: JSON.stringify({
        note: values.get("note"),
        attachment: file && file.size ? await filePayload(file) : null
      })
    });
    await syncData();
    return;
  }
  if (event.target.id === "homeworkForm") {
    await api("/homework", {
      method: "POST",
      body: JSON.stringify(Object.fromEntries(values.entries()))
    });
  }
  if (event.target.id === "materialForm") {
    const file = values.get("attachment");
    await api("/materials", {
      method: "POST",
      body: JSON.stringify({
        title: values.get("title"),
        group: values.get("group"),
        kind: values.get("kind"),
        url: values.get("url"),
        description: values.get("description"),
        attachment: file && file.size ? await filePayload(file) : null
      })
    });
    await syncData();
    return;
  }
  if (event.target.id === "lessonForm") {
    await api("/lessons", {
      method: "POST",
      body: JSON.stringify(Object.fromEntries(values.entries()))
    });
  }
  if (event.target.id === "groupForm") {
    await api("/groups", {
      method: "POST",
      body: JSON.stringify(Object.fromEntries(values.entries()))
    });
  }
  if (event.target.id === "studentForm") {
    await api(`/groups/${state.selectedGroupId || state.groups[0].id}/students`, {
      method: "POST",
      body: JSON.stringify(Object.fromEntries(values.entries()))
    });
  }
  if (event.target.id === "addByPhoneForm") {
    const errorEl = document.querySelector("#addByPhoneError");
    const successEl = document.querySelector("#addByPhoneSuccess");
    errorEl.hidden = true;
    successEl.hidden = true;
    const data = Object.fromEntries(values.entries());
    try {
      const student = await api(`/groups/${data.groupId}/add-by-phone`, {
        method: "POST",
        body: JSON.stringify({ phone: data.phone })
      });
      successEl.textContent = `${student.name} добавлен в группу.`;
      successEl.hidden = false;
      event.target.reset();
      await syncData();
    } catch (err) {
      errorEl.textContent = err.message;
      errorEl.hidden = false;
    }
    return;
  }
  if (event.target.id === "inviteForm") {
    const invitation = await api("/invitations", {
      method: "POST",
      body: JSON.stringify(Object.fromEntries(values.entries()))
    });
    state.invitationLink = `${window.location.origin}${window.location.pathname}?invite=${invitation.token}`;
    render();
    return;
  }
  if (event.target.id === "questionForm") {
    await api("/messages", {
      method: "POST",
      body: JSON.stringify(Object.fromEntries(values.entries()))
    });
    await syncData();
    return;
  }
  if (event.target.id === "assessmentForm") {
    const questionCount = event.target.querySelectorAll(".question-builder").length;
    const questions = Array.from({ length: questionCount }, (_, index) => ({
      text: values.get(`question-${index}`),
      type: values.get(`type-${index}`),
      options: [0, 1, 2, 3].map((option) => values.get(`option-${index}-${option}`)),
      correct: values.getAll(`correct-${index}`).map(Number),
      correctText: values.get(`text-answer-${index}`),
      points: Number(values.get(`points-${index}`))
    }));
    await api("/assessments", {
      method: "POST",
      body: JSON.stringify({ kind: values.get("kind"), title: values.get("title"), group: values.get("group"), timeLimit: Number(values.get("timeLimit")), questions })
    });
    await syncData();
    return;
  }
  if (event.target.dataset.assessment) {
    const assessment = state.assessments.find((item) => item.id === event.target.dataset.assessment);
    const answers = await Promise.all(assessment.questions.map(async (question, index) => {
      if (question.type === "multiple") return values.getAll(`answer-${index}`).map(Number);
      if (question.type === "single") return Number(values.get(`answer-${index}`));
      if (question.type === "file") {
        const file = values.get(`answer-${index}`);
        return file && file.size ? filePayload(file) : null;
      }
      return String(values.get(`answer-${index}`) || "").trim();
    }));
    await api(`/assessments/${assessment.id}/submit`, {
      method: "POST",
      body: JSON.stringify({ answers })
    });
    await syncData();
    return;
  }
  await syncData();
});

async function completePhoneLogin(credentials) {
  try {
    showLoginError();
    const payload = await api("/auth/verify-code", {
      method: "POST",
      body: JSON.stringify(credentials)
    });
    token = payload.token;
    sessionStorage.setItem(tokenKey, token);
    state.view = "today";
    await syncData();
  } catch (error) {
    showLoginError(error.message);
  }
}

loginForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  const credentials = Object.fromEntries(new FormData(event.target).entries());
  try {
    showLoginError();
    const payload = await api("/auth/login-phone", {
      method: "POST",
      body: JSON.stringify(credentials)
    });
    token = payload.token;
    sessionStorage.setItem(tokenKey, token);
    state.view = "today";
    await syncData();
  } catch (error) {
    showLoginError(error.message);
  }
});

signupForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  try {
    showSignupError();
    const credentials = Object.fromEntries(new FormData(event.target).entries());
    if (!signupCodeRequested) {
      const response = await api("/auth/request-code", {
        method: "POST",
        body: JSON.stringify({ phone: credentials.phone, purpose: "signup" })
      });
      signupCodeRequested = true;
      signupCodeField.hidden = false;
      document.querySelector("#signupPasswordField").hidden = false;
      signupSubmit.textContent = "Создать кабинет";
      if (response.demoCode) {
        signupDemoCode.hidden = false;
        signupDemoCode.textContent = `Тестовый код: ${response.demoCode}`;
      }
      return;
    }
    const payload = await api("/auth/verify-code", {
      method: "POST",
      body: JSON.stringify(credentials)
    });
    token = payload.token;
    sessionStorage.setItem(tokenKey, token);
    state.view = "today";
    await syncData();
  } catch (error) {
    showSignupError(error.message);
  }
});

registerForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  try {
    showRegisterError();
    const credentials = Object.fromEntries(new FormData(event.target).entries());
    if (!registerCodeRequested) {
      const response = await api("/auth/request-code", {
        method: "POST",
        body: JSON.stringify({ phone: credentials.phone, purpose: "register", inviteToken: state.invitation.token })
      });
      registerCodeRequested = true;
      registerCodeField.hidden = false;
      registerSubmit.textContent = "Создать кабинет";
      if (response.demoCode) {
        registerDemoCode.hidden = false;
        registerDemoCode.textContent = `Тестовый код: ${response.demoCode}`;
      }
      return;
    }
    const payload = await api("/auth/verify-code", {
      method: "POST",
      body: JSON.stringify({ ...credentials, inviteToken: state.invitation.token })
    });
    token = payload.token;
    sessionStorage.setItem(tokenKey, token);
    state.view = "today";
    window.history.replaceState({}, "", window.location.pathname);
    await syncData();
  } catch (error) {
    showRegisterError(error.message);
  }
});

document.querySelector("#backToLogin").addEventListener("click", () => {
  state.invitation = null;
  authMode = "login";
  window.history.replaceState({}, "", window.location.pathname);
  render();
});

loginTabButton.addEventListener("click", () => setAuthMode("login"));
signupTabButton.addEventListener("click", () => setAuthMode("signup"));

document.querySelector("#accountButton").addEventListener("click", () => {
  token = "";
  sessionStorage.removeItem(tokenKey);
  state.signedIn = false;
  loginCodeRequested = false;
  loginCodeField.hidden = true;
  loginDemoCode.hidden = true;
  loginSubmit.textContent = "Войти";
  signupCodeRequested = false;
  signupCodeField.hidden = true;
  document.querySelector("#signupPasswordField").hidden = true;
  signupDemoCode.hidden = true;
  signupSubmit.textContent = "Получить код";
  authMode = "login";
  render();
});
document.querySelector("#endCall").addEventListener("click", closeMeeting);
document.querySelector("#micButton").addEventListener("click", async (event) => {
  if (state.role === "student" && !activeRoom?.self?.canMic) {
    await api("/video/control", {
      method: "POST",
      body: JSON.stringify({ lessonId: state.meeting, action: "requestMic" })
    });
    updateConnectionStatus("Запрос отправлен", "Преподаватель увидит, что вы хотите говорить.");
    await refreshRoom();
    return;
  }
  const track = mediaStream?.getAudioTracks()[0];
  if (!track) return;
  track.enabled = !track.enabled;
  setMicControl(track.enabled);
  await refreshRoom();
});
document.querySelector("#cameraButton").addEventListener("click", (event) => {
  if (state.role === "student" && !activeRoom?.self?.canCamera) {
    updateConnectionStatus("Камера заблокирована", "Преподаватель должен сначала разрешить включение камеры.");
    return;
  }
  const track = mediaStream?.getVideoTracks()[0];
  if (!track) return;
  track.enabled = !track.enabled;
  setCameraControl(track.enabled);
  refreshRoom();
});
handButton.addEventListener("click", async () => {
  await api("/video/control", {
    method: "POST",
    body: JSON.stringify({ lessonId: state.meeting, action: "raiseHand" })
  });
  await refreshRoom();
});
participantsList.addEventListener("click", async (event) => {
  const actionButton = event.target.closest("[data-room-action][data-member]");
  if (!actionButton) return;
  await api("/video/control", {
    method: "POST",
    body: JSON.stringify({
      lessonId: state.meeting,
      action: actionButton.dataset.roomAction,
      memberId: actionButton.dataset.member
    })
  });
  await refreshRoom();
});
roomSettings.addEventListener("change", async () => {
  if (state.role !== "teacher") return;
  await api("/video/settings", {
    method: "POST",
    body: JSON.stringify({
      lessonId: state.meeting,
      admission: roomSettings.elements.admission.checked ? "approve" : "open",
      muteStudentsOnJoin: roomSettings.elements.muteStudentsOnJoin.checked,
      cameraOffOnJoin: roomSettings.elements.cameraOffOnJoin.checked
    })
  });
  await refreshRoom();
});
roomSettings.addEventListener("click", async (event) => {
  const actionButton = event.target.closest("[data-room-action]");
  if (!actionButton) return;
  await api("/video/control", {
    method: "POST",
    body: JSON.stringify({ lessonId: state.meeting, action: actionButton.dataset.roomAction })
  });
  await refreshRoom();
});
document.querySelector("#lessonChatForm").addEventListener("submit", async (event) => {
  event.preventDefault();
  const text = new FormData(event.target).get("text");
  try {
    await api("/video/messages", {
      method: "POST",
      body: JSON.stringify({ lessonId: state.meeting, text })
    });
    event.target.reset();
    await refreshRoom();
  } catch (error) {
    updateConnectionStatus("Сообщение не отправлено", error.message);
  }
});
document.querySelector("#shareButton").addEventListener("click", async (event) => {
  if (!peerConnection || !mediaStream || sharingScreen) return;
  try {
    const screen = await navigator.mediaDevices.getDisplayMedia({ video: true });
    const screenTrack = screen.getVideoTracks()[0];
    const sender = peerConnection.getSenders().find((item) => item.track?.kind === "video");
    if (!sender) throw new Error("No outgoing video track");
    await sender.replaceTrack(screenTrack);
    localVideo.srcObject = screen;
    sharingScreen = true;
    event.currentTarget.classList.add("active");
    event.currentTarget.setAttribute("aria-pressed", "true");
    screenTrack.addEventListener("ended", async () => {
      const cameraTrack = mediaStream.getVideoTracks()[0];
      await sender.replaceTrack(cameraTrack);
      localVideo.srcObject = mediaStream;
      sharingScreen = false;
      event.currentTarget.classList.remove("active");
      event.currentTarget.setAttribute("aria-pressed", "false");
    });
  } catch {
    updateConnectionStatus("Экран не выбран", "Видеозвонок продолжается без демонстрации экрана.");
  }
});

async function bootstrap() {
  render();
  if (invitationToken && !token) {
    try {
      state.invitation = await api(`/invitations/${encodeURIComponent(invitationToken)}`);
      render();
    } catch (error) {
      showLoginError(error.message);
    }
  }
  if (!token) return;
  try {
    await syncData();
  } catch {
    token = "";
    sessionStorage.removeItem(tokenKey);
    state.signedIn = false;
    render();
  }
}

bootstrap();

if ("serviceWorker" in navigator) {
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("./sw.js").catch(() => {});
  });
}
