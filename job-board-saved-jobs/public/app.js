const elements = {
  jobs: document.querySelector("#jobs"),
  savedJobs: document.querySelector("#saved-jobs"),
  search: document.querySelector("#search"),
  status: document.querySelector("#status"),
  jobsCount: document.querySelector("#jobs-count"),
  savedCount: document.querySelector("#saved-count"),
  savedCaption: document.querySelector("#saved-caption"),
};

const state = {
  jobs: [],
  savedJobs: [],
  query: "",
};

let activeSearch;
let searchTimer;

async function requestJSON(url, options = {}) {
  const response = await fetch(url, options);
  let data;
  try {
    data = await response.json();
  } catch {
    throw new Error("The server returned an unreadable response.");
  }
  if (!response.ok) throw new Error(data.error || "That request could not be completed.");
  return data;
}

function announce(message, isError = false) {
  elements.status.textContent = message;
  elements.status.classList.toggle("is-error", isError);
}

function makeEmptyState(title, description) {
  const item = document.createElement("li");
  item.className = "empty-card";
  const heading = document.createElement("strong");
  const copy = document.createElement("span");
  heading.textContent = title;
  copy.textContent = description;
  item.append(heading, copy);
  return item;
}

function companyInitials(company) {
  return company
    .split(/\s+/)
    .map((word) => word[0] ?? "")
    .join("")
    .slice(0, 2)
    .toUpperCase();
}

function makeFact(icon, value, label) {
  const fact = document.createElement("span");
  fact.className = "job-fact";
  const symbol = document.createElement("span");
  symbol.className = "fact-icon";
  symbol.setAttribute("aria-hidden", "true");
  symbol.textContent = icon;
  const text = document.createElement("span");
  text.textContent = value;
  text.setAttribute("aria-label", `${label}: ${value}`);
  fact.append(symbol, text);
  return fact;
}

function makeJobCard(job, { isSaved = false, isSavedList = false } = {}) {
  const item = document.createElement("li");
  item.className = "job-card";

  const topLine = document.createElement("div");
  topLine.className = "card-topline";

  const companyLockup = document.createElement("div");
  companyLockup.className = "company-lockup";
  const mark = document.createElement("span");
  mark.className = "company-mark";
  mark.setAttribute("aria-hidden", "true");
  mark.textContent = companyInitials(job.company);
  const company = document.createElement("span");
  company.className = "company-name";
  company.textContent = job.company;
  companyLockup.append(mark, company);

  const tag = document.createElement("span");
  tag.className = "role-tag";
  tag.textContent = "Internship";
  topLine.append(companyLockup, tag);

  const title = document.createElement("h3");
  title.textContent = job.title;

  const facts = document.createElement("div");
  facts.className = "job-facts";
  facts.append(
    makeFact("⌖", job.location, "Location"),
    makeFact("₹", `${new Intl.NumberFormat("en-IN").format(job.stipend)} / month`, "Monthly stipend"),
  );

  const button = document.createElement("button");
  button.type = "button";
  button.className = `card-action${isSaved ? " is-saved" : ""}${isSavedList ? " remove-action" : ""}`;
  button.textContent = isSavedList ? "Remove from saved" : isSaved ? "✓ Saved" : "+ Save this role";
  button.setAttribute("aria-label", isSavedList ? `Remove ${job.title} from saved roles` : `${isSaved ? "Already saved" : "Save"} ${job.title}`);
  button.disabled = isSaved && !isSavedList;
  button.addEventListener("click", () => {
    if (isSavedList) void removeJob(job);
    else if (!isSaved) void saveJob(job);
  });

  item.append(topLine, title, facts, button);
  return item;
}

function renderJobs() {
  elements.jobs.replaceChildren();
  const count = state.jobs.length;
  elements.jobsCount.textContent = state.query
    ? `${count} ${count === 1 ? "match" : "matches"}`
    : `${count} ${count === 1 ? "role" : "roles"} to explore`;

  if (count === 0) {
    const message = state.query
      ? "Try another title, company or location."
      : "There are no roles to show right now.";
    elements.jobs.append(makeEmptyState("No matches just yet", message));
    return;
  }

  const savedIds = new Set(state.savedJobs.map((job) => job.id));
  for (const job of state.jobs) {
    elements.jobs.append(makeJobCard(job, { isSaved: savedIds.has(job.id) }));
  }
}

function renderSavedJobs() {
  elements.savedJobs.replaceChildren();
  const count = state.savedJobs.length;
  elements.savedCount.textContent = String(count);
  elements.savedCaption.textContent = `${count} ${count === 1 ? "role" : "roles"} saved`;

  if (count === 0) {
    elements.savedJobs.append(makeEmptyState(
      "Your shortlist starts here",
      "Save a role above and it will be waiting for you here.",
    ));
    return;
  }

  for (const job of state.savedJobs) {
    elements.savedJobs.append(makeJobCard(job, { isSaved: true, isSavedList: true }));
  }
}

function renderPage() {
  renderJobs();
  renderSavedJobs();
}

async function loadSavedJobs() {
  state.savedJobs = await requestJSON("/api/saved");
  renderPage();
}

async function loadJobs(query = "") {
  activeSearch?.abort();
  const controller = new AbortController();
  activeSearch = controller;

  try {
    const url = `/api/jobs?q=${encodeURIComponent(query)}`;
    state.jobs = await requestJSON(url, { signal: controller.signal });
    state.query = query.trim();
    renderJobs();
  } catch (error) {
    if (error.name !== "AbortError") announce(error.message, true);
  }
}

async function saveJob(job) {
  try {
    await requestJSON("/api/saved", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ jobId: job.id }),
    });
    await loadSavedJobs();
    announce(`${job.title} is in your saved roles.`);
  } catch (error) {
    announce(error.message, true);
  }
}

async function removeJob(job) {
  try {
    await requestJSON(`/api/saved/${encodeURIComponent(job.id)}`, { method: "DELETE" });
    await loadSavedJobs();
    announce(`${job.title} was removed from your saved roles.`);
  } catch (error) {
    announce(error.message, true);
  }
}

async function startPage() {
  try {
    const [jobs, savedJobs] = await Promise.all([
      requestJSON("/api/jobs"),
      requestJSON("/api/saved"),
    ]);
    state.jobs = jobs;
    state.savedJobs = savedJobs;
    renderPage();
  } catch (error) {
    announce(error.message, true);
  }
}

elements.search.addEventListener("input", () => {
  clearTimeout(searchTimer);
  searchTimer = setTimeout(() => void loadJobs(elements.search.value), 140);
});

void startPage();
