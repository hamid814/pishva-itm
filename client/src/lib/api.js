const API_BASE_URL =
  import.meta.env.VITE_API_URL || 'http://localhost:5000/api';

const api = async (endpoint, options = {}) => {
  const { headers = {}, body, ...config } = options;

  const isFormData = body instanceof FormData;

  const response = await fetch(`${API_BASE_URL}${endpoint}`, {
    ...config,
    body: body && !isFormData ? JSON.stringify(body) : body,
    credentials: 'include',
    headers: {
      ...(body && !isFormData ? { 'Content-Type': 'application/json' } : {}),
      ...headers,
    },
  });

  const text = await response.text();

  let data = null;

  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = text;
  }

  if (!response.ok) {
    // everywhere use response.ok or response.success
    const error = new Error(data?.message || 'خطا در ارتباط با سرور');

    error.status = response.status;
    error.data = data;

    throw error; // i dont know what happens here
  }

  return data;
};

export default api;
