import apiClient from '../../api/client';

async function request(method, path, data, config = {}) {
  try {
    const res = await apiClient.request({
      method,
      url: `/api/life-doc${path}`,
      data,
      ...config,
    });
    return res.status === 204 ? null : res.data;
  } catch (err) {
    const detail = err?.response?.data?.detail || err?.message || '요청 처리에 실패했습니다';
    throw new Error(detail);
  }
}

export const api = {
  listDocuments: () => request('GET', '/documents'),
  getDocument: (id) => request('GET', `/documents/${id}`),
  uploadDocument: ({ file, text }) => {
    const form = new FormData();
    if (file) form.append('file', file);
    else form.append('text', text);
    return request('POST', '/documents', form, {
      headers: { 'Content-Type': 'multipart/form-data' },
    });
  },
  deleteDocument: (id) => request('DELETE', `/documents/${id}`),
  listMessages: (id) => request('GET', `/documents/${id}/messages`),
  sendChat: (id, message) => request('POST', `/documents/${id}/chat`, { message }),
  clearMessages: (id) => request('DELETE', `/documents/${id}/messages`),
  listTasks: () => request('GET', '/tasks'),
  updateTask: (id, patch) => request('PATCH', `/tasks/${id}`, patch),
};
