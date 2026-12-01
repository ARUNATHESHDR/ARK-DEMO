const API_BASE = 'http://localhost:8000';

export async function apiRequest(endpoint, method = 'GET', body = null) {
  const options = {
    method,
    headers: {
      'Content-Type': 'application/json',
    },
  };
  if (body) {
    options.body = JSON.stringify(body);
  }
  const response = await fetch(`${API_BASE}${endpoint}`, options);
  if (!response.ok) {
    const errText = await response.text();
    throw new Error(`API Error ${response.status}: ${errText}`);
  }
  return response.json();
}

// ---- Tracker ----
export const fetchTrackerProgress = (handles) =>
  apiRequest('/tracker/progress', 'POST', handles);

async function parseErrorDetail(response, fallbackMessage) {
  let message = `${fallbackMessage} (${response.status})`;
  try {
    const data = await response.json();
    if (data?.detail) {
      message = typeof data.detail === 'string' ? data.detail : JSON.stringify(data.detail);
    }
  } catch {
    const errText = await response.text().catch(() => '');
    if (errText) message = errText;
  }
  return message;
}

export const fetchApplications = async ({ status = '', q = '' } = {}) => {
  const params = new URLSearchParams();
  if (status && status !== 'All') params.set('status', status);
  if (q && q.trim()) params.set('q', q.trim());
  const qs = params.toString();
  const response = await fetch(`${API_BASE}/tracker/applications${qs ? `?${qs}` : ''}`);
  if (!response.ok) {
    throw new Error(await parseErrorDetail(response, 'Failed to load saved applications'));
  }
  return response.json();
};

export const saveJobApplication = async (payload) => {
  const response = await fetch(`${API_BASE}/tracker/applications`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  if (!response.ok) {
    const err = new Error(await parseErrorDetail(response, 'Failed to save job application'));
    err.status = response.status;
    throw err;
  }
  return response.json();
};

export const updateJobApplication = async (id, payload) => {
  const response = await fetch(`${API_BASE}/tracker/applications/${id}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  if (!response.ok) {
    throw new Error(await parseErrorDetail(response, 'Failed to update job application'));
  }
  return response.json();
};

export const deleteJobApplication = async (id) => {
  const response = await fetch(`${API_BASE}/tracker/applications/${id}`, {
    method: 'DELETE',
  });
  if (!response.ok) {
    throw new Error(await parseErrorDetail(response, 'Failed to remove saved application'));
  }
  return response.json();
};

// ---- Resume ----
export const tailorResume = (payload) =>
  apiRequest('/resume/tailor', 'POST', payload);

export const uploadAndTailorResume = async (formData) => {
  const response = await fetch(`${API_BASE}/resume/upload`, {
    method: 'POST',
    body: formData,
  });
  if (!response.ok) {
    const errText = await response.text();
    throw new Error(`Upload Error ${response.status}: ${errText}`);
  }
  return response.json();
};

export const fetchResumeHistory = () =>
  apiRequest('/resume/history', 'GET');

export const saveTailoredResume = (payload) =>
  apiRequest('/resume/save', 'POST', payload);

export const deleteResumeFromHistory = (id) =>
  apiRequest(`/resume/${id}`, 'DELETE');

// ---- Interview ----
export const fetchCompanies = () =>
  apiRequest('/interview/companies', 'GET');

export const startInterview = (payload) =>
  apiRequest('/interview/start', 'POST', payload);

export const answerInterview = (payload) =>
  apiRequest('/interview/answer', 'POST', payload);

// ---- Discovery ----
export const fetchHackathons = (query) =>
  apiRequest('/discover/hackathons', 'POST', { query });

export const fetchCourses = (query, aimed_role) =>
  apiRequest('/discover/courses', 'POST', { query, aimed_role });

export const fetchJobs = (payload) =>
  apiRequest('/discover/jobs', 'POST', payload);

export const discoverJobsFromResume = async (formData) => {
  const response = await fetch(`${API_BASE}/discover/jobs/from-resume`, {
    method: 'POST',
    body: formData,
  });
  if (!response.ok) {
    let message = `Resume job discovery failed (${response.status})`;
    try {
      const data = await response.json();
      if (data?.detail) message = data.detail;
    } catch {
      const errText = await response.text().catch(() => '');
      if (errText) message = errText;
    }
    throw new Error(message);
  }
  return response.json();
};

export const discoverJobsFromVault = async (payload) => {
  const response = await fetch(`${API_BASE}/discover/jobs/from-vault`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  if (!response.ok) {
    let message = `Tailored Vault job discovery failed (${response.status})`;
    try {
      const data = await response.json();
      if (data?.detail) message = data.detail;
    } catch {
      const errText = await response.text().catch(() => '');
      if (errText) message = errText;
    }
    throw new Error(message);
  }
  return response.json();
};
