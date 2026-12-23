import { useCallback, useEffect, useRef, useState } from 'react';
import { Ban, Edit3, Megaphone, Plus, Shield, Trash2, Users } from 'lucide-react';
import apiClient from '../api/client';
import Header from '../components/Header';
import EnglishProfileFields from '../components/EnglishProfileFields';
import { useAuth } from '../context/AuthContext';

export default function AdminPage() {
  const { user: currentAdmin } = useAuth();

  const [users, setUsers] = useState([]);
  const [blockedEmails, setBlockedEmails] = useState([]);
  const [announcements, setAnnouncements] = useState([]);
  const [loading, setLoading] = useState(true);
  const [feedback, setFeedback] = useState({ type: '', message: '' });

  // Announcement form (create / edit)
  const [editingAnnId, setEditingAnnId] = useState(null);
  const [annTitle, setAnnTitle] = useState('');
  const [annContent, setAnnContent] = useState('');
  const [annActive, setAnnActive] = useState(true);

  // Add user modal
  const addDialogRef = useRef(null);
  const [addUsername, setAddUsername] = useState('');
  const [addName, setAddName] = useState('');
  const [addEmail, setAddEmail] = useState('');
  const [addPassword, setAddPassword] = useState('');
  const [addPasswordConfirm, setAddPasswordConfirm] = useState('');
  const [addRole, setAddRole] = useState('USER');
  const [addError, setAddError] = useState('');

  // Block email form
  const [blockPattern, setBlockPattern] = useState('');
  const [blockMatchType, setBlockMatchType] = useState('EXACT');
  const [blockReason, setBlockReason] = useState('');

  // Edit user modal
  const editDialogRef = useRef(null);
  const [editingUser, setEditingUser] = useState(null);
  const [editName, setEditName] = useState('');
  const [editNameEn, setEditNameEn] = useState('');
  const [editGender, setEditGender] = useState('');
  const [editEmail, setEditEmail] = useState('');
  const [editRole, setEditRole] = useState('USER');
  const [editPassword, setEditPassword] = useState('');
  const [editPasswordConfirm, setEditPasswordConfirm] = useState('');
  const [editError, setEditError] = useState('');

  // Delete user confirmation modal
  const deleteDialogRef = useRef(null);
  const [deletingUser, setDeletingUser] = useState(null);

  const loadData = useCallback(async () => {
    try {
      const [usersRes, blocksRes, annsRes] = await Promise.all([
        apiClient.get('/api/admin/users'),
        apiClient.get('/api/admin/blocked-emails'),
        apiClient.get('/api/admin/announcements'),
      ]);
      setUsers(usersRes.data);
      setBlockedEmails(blocksRes.data);
      setAnnouncements(annsRes.data);
    } catch (err) {
      setFeedback({
        type: 'error',
        message: err.response?.data?.detail || '관리자 데이터를 불러오지 못했습니다.',
      });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const openAddDialog = () => {
    setAddUsername('');
    setAddName('');
    setAddEmail('');
    setAddPassword('');
    setAddPasswordConfirm('');
    setAddRole('USER');
    setAddError('');
    addDialogRef.current?.showModal();
  };

  const closeAddDialog = () => {
    addDialogRef.current?.close();
  };

  const addPasswordsMismatch =
    addPasswordConfirm.length > 0 && addPassword !== addPasswordConfirm;

  const handleCreateUser = async (e) => {
    e.preventDefault();
    setAddError('');
    if (addPassword !== addPasswordConfirm) {
      setAddError('비밀번호와 비밀번호 확인이 일치하지 않습니다.');
      return;
    }
    try {
      const res = await apiClient.post('/api/admin/users', {
        username: addUsername,
        name: addName,
        email: addEmail,
        password: addPassword,
        role: addRole,
      });
      setUsers((prev) => [...prev, res.data]);
      setFeedback({
        type: 'success',
        message: `${res.data.username} 사용자가 추가되었습니다.`,
      });
      closeAddDialog();
    } catch (err) {
      setAddError(err.response?.data?.detail || '사용자 추가에 실패했습니다.');
    }
  };

  const resetAnnouncementForm = () => {
    setEditingAnnId(null);
    setAnnTitle('');
    setAnnContent('');
    setAnnActive(true);
  };

  const handleSaveAnnouncement = async (e) => {
    e.preventDefault();
    setFeedback({ type: '', message: '' });
    try {
      if (editingAnnId) {
        const res = await apiClient.patch(`/api/admin/announcements/${editingAnnId}`, {
          title: annTitle,
          content: annContent,
          is_active: annActive,
        });
        setAnnouncements((prev) => prev.map((a) => (a.id === editingAnnId ? res.data : a)));
        setFeedback({ type: 'success', message: '공지사항이 수정되었습니다.' });
      } else {
        const res = await apiClient.post('/api/admin/announcements', {
          title: annTitle,
          content: annContent,
          is_active: annActive,
        });
        setAnnouncements((prev) => [res.data, ...prev]);
        setFeedback({ type: 'success', message: '공지사항이 등록되었습니다.' });
      }
      resetAnnouncementForm();
    } catch (err) {
      setFeedback({
        type: 'error',
        message: err.response?.data?.detail || '공지사항 저장에 실패했습니다.',
      });
    }
  };

  const handleEditAnnouncement = (item) => {
    setEditingAnnId(item.id);
    setAnnTitle(item.title);
    setAnnContent(item.content);
    setAnnActive(item.is_active);
  };

  const handleDeleteAnnouncement = async (id) => {
    setFeedback({ type: '', message: '' });
    try {
      await apiClient.delete(`/api/admin/announcements/${id}`);
      setAnnouncements((prev) => prev.filter((a) => a.id !== id));
      if (editingAnnId === id) resetAnnouncementForm();
      setFeedback({ type: 'success', message: '공지사항이 삭제되었습니다.' });
    } catch (err) {
      setFeedback({
        type: 'error',
        message: err.response?.data?.detail || '공지사항 삭제에 실패했습니다.',
      });
    }
  };

  const openEditDialog = (targetUser) => {
    setEditingUser(targetUser);
    setEditName(targetUser.name);
    setEditNameEn(targetUser.name_en || '');
    setEditGender(targetUser.gender || '');
    setEditEmail(targetUser.email);
    setEditRole(targetUser.role);
    setEditPassword('');
    setEditPasswordConfirm('');
    setEditError('');
    editDialogRef.current?.showModal();
  };

  const closeEditDialog = () => {
    editDialogRef.current?.close();
    setEditingUser(null);
  };

  const editPasswordsMismatch =
    (editPassword.length > 0 || editPasswordConfirm.length > 0) &&
    editPassword !== editPasswordConfirm;

  const handleSaveUser = async (e) => {
    e.preventDefault();
    if (!editingUser) return;
    setEditError('');

    if (editPassword.trim() || editPasswordConfirm.trim()) {
      if (editPassword !== editPasswordConfirm) {
        setEditError('새 비밀번호와 비밀번호 확인이 일치하지 않습니다.');
        return;
      }
    }

    const payload = {
      name: editName,
      name_en: editNameEn,
      gender: editGender || null,
      email: editEmail,
      role: editRole,
    };
    if (editPassword.trim()) {
      payload.password = editPassword.trim();
    }

    try {
      const res = await apiClient.patch(`/api/admin/users/${editingUser.id}`, payload);
      setUsers((prev) =>
        prev.map((u) => (u.id === editingUser.id ? res.data : u))
      );
      setFeedback({
        type: 'success',
        message: `${res.data.username} 사용자 정보가 수정되었습니다.`,
      });
      closeEditDialog();
    } catch (err) {
      setEditError(err.response?.data?.detail || '사용자 정보 수정에 실패했습니다.');
    }
  };

  const openDeleteDialog = (targetUser) => {
    setDeletingUser(targetUser);
    deleteDialogRef.current?.showModal();
  };

  const closeDeleteDialog = () => {
    deleteDialogRef.current?.close();
    setDeletingUser(null);
  };

  const handleConfirmDelete = async () => {
    if (!deletingUser) return;
    try {
      await apiClient.delete(`/api/admin/users/${deletingUser.id}`);
      setUsers((prev) => prev.filter((u) => u.id !== deletingUser.id));
      setFeedback({
        type: 'success',
        message: `${deletingUser.username} 계정이 삭제되었습니다.`,
      });
      closeDeleteDialog();
    } catch (err) {
      setFeedback({
        type: 'error',
        message: err.response?.data?.detail || '사용자 삭제에 실패했습니다.',
      });
      closeDeleteDialog();
    }
  };

  const handleAddBlockedEmail = async (e) => {
    e.preventDefault();
    setFeedback({ type: '', message: '' });
    try {
      const res = await apiClient.post('/api/admin/blocked-emails', {
        email_pattern: blockPattern,
        match_type: blockMatchType,
        reason: blockReason || null,
      });
      setBlockedEmails((prev) => [res.data, ...prev]);
      setBlockPattern('');
      setBlockReason('');
      setFeedback({
        type: 'success',
        message: `'${res.data.email_pattern}' 가입 차단이 등록되었습니다.`,
      });
    } catch (err) {
      setFeedback({
        type: 'error',
        message: err.response?.data?.detail || '차단 등록에 실패했습니다.',
      });
    }
  };

  const handleRemoveBlockedEmail = async (blockId) => {
    setFeedback({ type: '', message: '' });
    try {
      await apiClient.delete(`/api/admin/blocked-emails/${blockId}`);
      setBlockedEmails((prev) => prev.filter((b) => b.id !== blockId));
      setFeedback({ type: 'success', message: '이메일 차단이 해제되었습니다.' });
    } catch (err) {
      setFeedback({
        type: 'error',
        message: err.response?.data?.detail || '차단 해제에 실패했습니다.',
      });
    }
  };

  return (
    <div className="min-h-screen bg-slate-50">
      <Header />

      <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-8">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <h1 className="text-xl font-bold text-slate-900 flex items-center gap-2">
              <Shield className="w-5 h-5 text-indigo-600" aria-hidden="true" />
              <span>시스템 관리자 콘솔</span>
            </h1>
          </div>
        </div>

        {feedback.message && (
          <div
            role={feedback.type === 'error' ? 'alert' : 'status'}
            data-testid="admin-feedback"
            className={`rounded-xl border px-4 py-3 text-sm ${
              feedback.type === 'error'
                ? 'bg-red-50 border-red-200 text-red-700'
                : 'bg-emerald-50 border-emerald-200 text-emerald-700'
            }`}
          >
            {feedback.message}
          </div>
        )}

        {loading ? (
          <div className="py-12 text-center text-sm text-slate-500">불러오는 중...</div>
        ) : (
          <>
            {/* 0. Announcements Management */}
            <section
              aria-labelledby="admin-announcements-heading"
              className="rounded-2xl bg-white border border-slate-200 shadow-sm p-6"
            >
              <h2
                id="admin-announcements-heading"
                className="text-base font-bold text-slate-900 flex items-center gap-2 mb-4"
              >
                <Megaphone className="w-5 h-5 text-indigo-600" aria-hidden="true" />
                <span>전체 공지사항 관리 (추가 / 변경 / 삭제)</span>
              </h2>

              <form onSubmit={handleSaveAnnouncement} className="space-y-3 mb-5">
                <div className="flex flex-col sm:flex-row gap-3">
                  <input
                    type="text"
                    required
                    data-testid="announcement-title-input"
                    value={annTitle}
                    onChange={(e) => setAnnTitle(e.target.value)}
                    placeholder="공지 제목을 입력하세요"
                    className="flex-1 rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  />
                  <label className="inline-flex items-center gap-2 text-sm text-slate-700 whitespace-nowrap">
                    <input
                      type="checkbox"
                      data-testid="announcement-active-checkbox"
                      checked={annActive}
                      onChange={(e) => setAnnActive(e.target.checked)}
                      className="rounded border-slate-300 text-indigo-600"
                    />
                    로그인 시 표시
                  </label>
                </div>
                <textarea
                  required
                  rows={2}
                  data-testid="announcement-content-input"
                  value={annContent}
                  onChange={(e) => setAnnContent(e.target.value)}
                  placeholder="공지 내용을 입력하세요"
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
                <div className="flex items-center gap-2">
                  <button
                    type="submit"
                    data-testid="announcement-save-btn"
                    className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-700"
                  >
                    <Plus className="w-4 h-4" aria-hidden="true" />
                    <span>{editingAnnId ? '공지 수정 저장' : '공지 등록'}</span>
                  </button>
                  {editingAnnId && (
                    <button
                      type="button"
                      onClick={resetAnnouncementForm}
                      className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
                    >
                      취소
                    </button>
                  )}
                </div>
              </form>

              <div className="table-wrapper rounded-xl border border-slate-200">
                <table className="w-full text-left text-sm border-collapse">
                  <thead className="bg-slate-50 text-slate-600 border-b border-slate-200">
                    <tr>
                      <th scope="col" className="px-4 py-3 font-semibold">제목</th>
                      <th scope="col" className="px-4 py-3 font-semibold">내용</th>
                      <th scope="col" className="px-4 py-3 font-semibold">상태</th>
                      <th scope="col" className="px-4 py-3 font-semibold text-right">관리 작업</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {announcements.length === 0 ? (
                      <tr>
                        <td colSpan={4} className="px-4 py-6 text-center text-slate-500">
                          등록된 공지사항이 없습니다.
                        </td>
                      </tr>
                    ) : (
                      announcements.map((a) => (
                        <tr key={a.id} className="hover:bg-slate-50/70">
                          <td className="px-4 py-3 font-medium text-slate-900">{a.title}</td>
                          <td className="px-4 py-3 text-slate-600 whitespace-pre-line max-w-md">{a.content}</td>
                          <td className="px-4 py-3">
                            <span
                              className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                                a.is_active
                                  ? 'bg-emerald-100 text-emerald-700'
                                  : 'bg-slate-100 text-slate-600'
                              }`}
                            >
                              {a.is_active ? '노출 중' : '숨김'}
                            </span>
                          </td>
                          <td className="px-4 py-3 text-right space-x-2 whitespace-nowrap">
                            <button
                              type="button"
                              onClick={() => handleEditAnnouncement(a)}
                              data-testid={`announcement-edit-${a.id}`}
                              className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50"
                            >
                              <Edit3 className="w-3.5 h-3.5" aria-hidden="true" />
                              <span>수정</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDeleteAnnouncement(a.id)}
                              data-testid={`announcement-delete-${a.id}`}
                              className="inline-flex items-center gap-1 rounded-lg border border-red-200 bg-red-50 px-2.5 py-1 text-xs font-medium text-red-700 hover:bg-red-100"
                            >
                              <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                              <span>삭제</span>
                            </button>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </section>

            {/* 1. User Management */}
            <section
              aria-labelledby="admin-users-heading"
              className="rounded-2xl bg-white border border-slate-200 shadow-sm p-6"
            >
              <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
                <h2
                  id="admin-users-heading"
                  className="text-base font-bold text-slate-900 flex items-center gap-2"
                >
                  <Users className="w-5 h-5 text-indigo-600" aria-hidden="true" />
                  <span>가입 사용자 관리 (추가 / 정보 변경 / 삭제)</span>
                </h2>
                <button
                  type="button"
                  onClick={openAddDialog}
                  data-testid="admin-user-add-btn"
                  className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3.5 py-1.5 text-sm font-semibold text-white hover:bg-indigo-700"
                >
                  <Plus className="w-4 h-4" aria-hidden="true" />
                  <span>사용자 추가</span>
                </button>
              </div>

              <div
                tabIndex={0}
                role="region"
                aria-labelledby="admin-users-heading"
                className="table-wrapper rounded-xl border border-slate-200"
              >
                <table className="w-full text-left text-sm border-collapse">
                  <thead className="bg-slate-50 text-slate-600 border-b border-slate-200 sticky top-0">
                    <tr>
                      <th scope="col" className="px-4 py-3 font-semibold">사용자 ID</th>
                      <th scope="col" className="px-4 py-3 font-semibold">이름</th>
                      <th scope="col" className="px-4 py-3 font-semibold">E-mail</th>
                      <th scope="col" className="px-4 py-3 font-semibold">권한</th>
                      <th scope="col" className="px-4 py-3 font-semibold text-right">관리 작업</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {users.map((u) => {
                      const isSelf = currentAdmin?.id === u.id;
                      return (
                        <tr key={u.id} className="hover:bg-slate-50/70">
                          <th scope="row" className="px-4 py-3 font-medium text-slate-900">
                            {u.username}
                          </th>
                          <td className="px-4 py-3 text-slate-700">
                            {u.name}
                            {(u.name_en || u.gender) && (
                              <span className="block text-xs text-slate-500">
                                {[u.name_en, u.gender === 'male' ? '남성' : u.gender === 'female' ? '여성' : '']
                                  .filter(Boolean)
                                  .join(' · ')}
                              </span>
                            )}
                          </td>
                          <td className="px-4 py-3 text-slate-600">{u.email}</td>
                          <td className="px-4 py-3">
                            <span
                              className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                                u.role === 'ADMIN'
                                  ? 'bg-indigo-100 text-indigo-700'
                                  : 'bg-slate-100 text-slate-700'
                              }`}
                            >
                              {u.role}
                            </span>
                          </td>
                          <td className="px-4 py-3 text-right space-x-2 whitespace-nowrap">
                            <button
                              type="button"
                              onClick={() => openEditDialog(u)}
                              data-testid={`admin-user-edit-${u.username}`}
                              className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50"
                            >
                              <Edit3 className="w-3.5 h-3.5" aria-hidden="true" />
                              <span>정보변경</span>
                            </button>
                            {isSelf ? (
                              <span className="inline-block text-xs text-slate-400 px-2">
                                (본인 삭제불가)
                              </span>
                            ) : (
                              <button
                                type="button"
                                onClick={() => openDeleteDialog(u)}
                                data-testid={`admin-user-delete-${u.username}`}
                                className="inline-flex items-center gap-1 rounded-lg border border-red-200 bg-red-50 px-2.5 py-1 text-xs font-medium text-red-700 hover:bg-red-100"
                              >
                                <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                                <span>삭제</span>
                              </button>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </section>

            {/* 2. Blocked Emails */}
            <section
              aria-labelledby="admin-blocked-heading"
              className="rounded-2xl bg-white border border-slate-200 shadow-sm p-6"
            >
              <h2
                id="admin-blocked-heading"
                className="text-base font-bold text-slate-900 flex items-center gap-2 mb-4"
              >
                <Ban className="w-5 h-5 text-rose-600" aria-hidden="true" />
                <span>가입 차단 E-mail 설정 (특정 이메일 / 도메인 가입 제한)</span>
              </h2>

              <form
                onSubmit={handleAddBlockedEmail}
                className="grid grid-cols-1 sm:grid-cols-12 gap-3 mb-6 items-end"
              >
                <div className="sm:col-span-3">
                  <label
                    htmlFor="block-match-type"
                    className="block text-xs font-medium text-slate-600 mb-1"
                  >
                    차단 유형
                  </label>
                  <select
                    id="block-match-type"
                    name="match_type"
                    data-testid="blocked-email-match-type"
                    value={blockMatchType}
                    onChange={(e) => setBlockMatchType(e.target.value)}
                    className="w-full min-h-[40px] rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
                  >
                    <option value="EXACT">특정 이메일 (EXACT)</option>
                    <option value="DOMAIN">도메인 전체 (DOMAIN)</option>
                  </select>
                </div>

                <div className="sm:col-span-4">
                  <label
                    htmlFor="blocked-email-input"
                    className="block text-xs font-medium text-slate-600 mb-1"
                  >
                    이메일 / 도메인 패턴
                  </label>
                  <input
                    id="blocked-email-input"
                    name="email_pattern"
                    type="text"
                    required
                    autoCorrect="off"
                    autoCapitalize="none"
                    spellCheck={false}
                    data-testid="blocked-email-input"
                    value={blockPattern}
                    onChange={(e) => setBlockPattern(e.target.value)}
                    placeholder={
                      blockMatchType === 'DOMAIN' ? '@spam-domain.com' : 'bad@spam.com'
                    }
                    className="w-full min-h-[40px] rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900"
                  />
                </div>

                <div className="sm:col-span-3">
                  <label
                    htmlFor="blocked-email-reason"
                    className="block text-xs font-medium text-slate-600 mb-1"
                  >
                    차단 사유 (선택)
                  </label>
                  <input
                    id="blocked-email-reason"
                    name="reason"
                    type="text"
                    data-testid="blocked-email-reason"
                    value={blockReason}
                    onChange={(e) => setBlockReason(e.target.value)}
                    placeholder="차단 사유 입력"
                    className="w-full min-h-[40px] rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900"
                  />
                </div>

                <div className="sm:col-span-2">
                  <button
                    type="submit"
                    data-testid="blocked-email-add-btn"
                    className="w-full min-h-[40px] inline-flex items-center justify-center gap-1.5 rounded-lg bg-rose-600 text-white px-3 py-2 text-sm font-semibold hover:bg-rose-700 transition-colors"
                  >
                    <Plus className="w-4 h-4" aria-hidden="true" />
                    <span>차단 추가</span>
                  </button>
                </div>
              </form>

              <div
                tabIndex={0}
                role="region"
                aria-labelledby="admin-blocked-heading"
                className="table-wrapper rounded-xl border border-slate-200"
              >
                <table className="w-full text-left text-sm border-collapse">
                  <thead className="bg-slate-50 text-slate-600 border-b border-slate-200 sticky top-0">
                    <tr>
                      <th scope="col" className="px-4 py-3 font-semibold">차단 대상 패턴</th>
                      <th scope="col" className="px-4 py-3 font-semibold">유형</th>
                      <th scope="col" className="px-4 py-3 font-semibold">사유</th>
                      <th scope="col" className="px-4 py-3 font-semibold text-right">관리</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {blockedEmails.length === 0 ? (
                      <tr>
                        <td colSpan={4} className="px-4 py-6 text-center text-slate-400">
                          등록된 가입 차단 이메일이 없습니다.
                        </td>
                      </tr>
                    ) : (
                      blockedEmails.map((b) => (
                        <tr key={b.id} className="hover:bg-slate-50/70">
                          <th scope="row" className="px-4 py-3 font-medium text-slate-900">
                            {b.email_pattern}
                          </th>
                          <td className="px-4 py-3 text-slate-700">
                            {b.match_type === 'DOMAIN' ? '도메인 전체' : '특정 이메일'}
                          </td>
                          <td className="px-4 py-3 text-slate-600">{b.reason || '-'}</td>
                          <td className="px-4 py-3 text-right">
                            <button
                              type="button"
                              onClick={() => handleRemoveBlockedEmail(b.id)}
                              data-testid={`blocked-email-delete-${b.email_pattern}`}
                              className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50"
                            >
                              차단해제
                            </button>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </section>
          </>
        )}
      </main>

      {/* Native Add User Modal Dialog */}
      <dialog
        ref={addDialogRef}
        aria-labelledby="add-user-dialog-title"
        closedby="closerequest"
        className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-xl"
      >
        <h1 id="add-user-dialog-title" className="text-lg font-bold text-slate-900 mb-4">
          사용자 추가
        </h1>
        {addError && (
          <div
            role="alert"
            data-testid="admin-add-error"
            className="mb-4 rounded-lg bg-red-50 border border-red-200 px-3 py-2 text-sm text-red-700"
          >
            {addError}
          </div>
        )}
        <form onSubmit={handleCreateUser} className="space-y-3">
          <div>
            <label htmlFor="add-user-username" className="block text-sm font-medium text-slate-700 mb-1">
              사용자 ID
            </label>
            <input
              id="add-user-username"
              type="text"
              required
              data-testid="admin-add-username"
              value={addUsername}
              onChange={(e) => setAddUsername(e.target.value)}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label htmlFor="add-user-name" className="block text-sm font-medium text-slate-700 mb-1">
              이름
            </label>
            <input
              id="add-user-name"
              type="text"
              required
              data-testid="admin-add-name"
              value={addName}
              onChange={(e) => setAddName(e.target.value)}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label htmlFor="add-user-email" className="block text-sm font-medium text-slate-700 mb-1">
              E-mail
            </label>
            <input
              id="add-user-email"
              type="email"
              required
              data-testid="admin-add-email"
              value={addEmail}
              onChange={(e) => setAddEmail(e.target.value)}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label htmlFor="add-user-password" className="block text-sm font-medium text-slate-700 mb-1">
              비밀번호
            </label>
            <input
              id="add-user-password"
              type="password"
              required
              minLength={4}
              data-testid="admin-add-password"
              value={addPassword}
              onChange={(e) => setAddPassword(e.target.value)}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label htmlFor="add-user-password-confirm" className="block text-sm font-medium text-slate-700 mb-1">
              비밀번호 확인
            </label>
            <input
              id="add-user-password-confirm"
              type="password"
              required
              minLength={4}
              data-testid="admin-add-password-confirm"
              value={addPasswordConfirm}
              onChange={(e) => setAddPasswordConfirm(e.target.value)}
              className={`w-full rounded-lg border px-3 py-2 text-sm ${
                addPasswordsMismatch ? 'border-red-400' : 'border-slate-300'
              }`}
              placeholder="비밀번호를 한 번 더 입력"
            />
            {addPasswordsMismatch && (
              <p
                data-testid="admin-add-password-mismatch"
                className="mt-1 text-xs text-red-600"
              >
                비밀번호가 일치하지 않습니다.
              </p>
            )}
          </div>
          <div>
            <label htmlFor="add-user-role" className="block text-sm font-medium text-slate-700 mb-1">
              권한
            </label>
            <select
              id="add-user-role"
              data-testid="admin-add-role"
              value={addRole}
              onChange={(e) => setAddRole(e.target.value)}
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
            >
              <option value="USER">USER</option>
              <option value="ADMIN">ADMIN</option>
            </select>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={closeAddDialog}
              className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
            >
              취소
            </button>
            <button
              type="submit"
              disabled={addPasswordsMismatch}
              data-testid="admin-add-save-btn"
              className="rounded-lg bg-indigo-600 text-white px-4 py-2 text-sm font-semibold hover:bg-indigo-700 disabled:opacity-60"
            >
              추가
            </button>
          </div>
        </form>
      </dialog>

      {/* Native Edit User Modal Dialog */}
      <dialog
        ref={editDialogRef}
        aria-labelledby="edit-user-dialog-title"
        closedby="closerequest"
        className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-xl"
      >
        <h1 id="edit-user-dialog-title" className="text-lg font-bold text-slate-900 mb-4">
          사용자 정보 변경 ({editingUser?.username})
        </h1>

        {editError && (
          <div
            role="alert"
            data-testid="admin-edit-error"
            className="mb-4 rounded-lg bg-red-50 border border-red-200 px-3 py-2 text-sm text-red-700"
          >
            {editError}
          </div>
        )}

        <form onSubmit={handleSaveUser} className="space-y-4">
          <div>
            <label
              htmlFor="edit-user-name"
              className="block text-sm font-medium text-slate-700 mb-1"
            >
              이름
            </label>
            <input
              id="edit-user-name"
              type="text"
              required
              data-testid="admin-edit-name"
              value={editName}
              onChange={(e) => setEditName(e.target.value)}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>

          <div>
            <label
              htmlFor="edit-user-email"
              className="block text-sm font-medium text-slate-700 mb-1"
            >
              E-mail
            </label>
            <input
              id="edit-user-email"
              type="email"
              required
              data-testid="admin-edit-email"
              value={editEmail}
              onChange={(e) => setEditEmail(e.target.value)}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>

          <div>
            <label
              htmlFor="edit-user-role"
              className="block text-sm font-medium text-slate-700 mb-1"
            >
              권한
            </label>
            <select
              id="edit-user-role"
              data-testid="admin-edit-role"
              value={editRole}
              onChange={(e) => setEditRole(e.target.value)}
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
            >
              <option value="USER">USER</option>
              <option value="ADMIN">ADMIN</option>
            </select>
          </div>

          <EnglishProfileFields
            idPrefix="admin-edit"
            nameEn={editNameEn}
            onNameEnChange={setEditNameEn}
            gender={editGender}
            onGenderChange={setEditGender}
            compact
          />

          <div>
            <label
              htmlFor="edit-user-password"
              className="block text-sm font-medium text-slate-700 mb-1"
            >
              새 비밀번호 (변경 시에만 입력)
            </label>
            <input
              id="edit-user-password"
              type="password"
              minLength={4}
              data-testid="admin-edit-password"
              value={editPassword}
              onChange={(e) => setEditPassword(e.target.value)}
              placeholder="변경하지 않으려면 비워두세요"
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>

          <div>
            <label
              htmlFor="edit-user-password-confirm"
              className="block text-sm font-medium text-slate-700 mb-1"
            >
              새 비밀번호 확인 (변경 시에만 입력)
            </label>
            <input
              id="edit-user-password-confirm"
              type="password"
              minLength={4}
              data-testid="admin-edit-password-confirm"
              value={editPasswordConfirm}
              onChange={(e) => setEditPasswordConfirm(e.target.value)}
              placeholder="새 비밀번호를 한 번 더 입력"
              className={`w-full rounded-lg border px-3 py-2 text-sm ${
                editPasswordsMismatch ? 'border-red-400' : 'border-slate-300'
              }`}
            />
            {editPasswordsMismatch && (
              <p
                data-testid="admin-edit-password-mismatch"
                className="mt-1 text-xs text-red-600"
              >
                새 비밀번호가 일치하지 않습니다.
              </p>
            )}
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={closeEditDialog}
              className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
            >
              취소
            </button>
            <button
              type="submit"
              disabled={editPasswordsMismatch}
              data-testid="admin-edit-save-btn"
              className="rounded-lg bg-indigo-600 text-white px-4 py-2 text-sm font-semibold hover:bg-indigo-700 disabled:opacity-60"
            >
              저장
            </button>
          </div>
        </form>
      </dialog>

      {/* Native Delete Confirmation Modal Dialog */}
      <dialog
        ref={deleteDialogRef}
        aria-labelledby="delete-user-dialog-title"
        closedby="any"
        className="w-full max-w-sm rounded-2xl border border-slate-200 bg-white p-6 shadow-xl"
      >
        <h1 id="delete-user-dialog-title" className="text-lg font-bold text-slate-900 mb-2">
          사용자 삭제 확인
        </h1>
        <p className="text-sm text-slate-600 mb-6">
          <strong>{deletingUser?.username}</strong> ({deletingUser?.email}) 계정을 삭제하시겠습니까?
          삭제 시 해당 사용자의 이용 기록도 함께 제거됩니다.
        </p>
        <div className="flex justify-end gap-2">
          <button
            type="button"
            autoFocus
            onClick={closeDeleteDialog}
            className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
          >
            취소
          </button>
          <button
            type="button"
            onClick={handleConfirmDelete}
            data-testid="admin-delete-confirm-btn"
            className="rounded-lg bg-red-600 text-white px-4 py-2 text-sm font-semibold hover:bg-red-700"
          >
            삭제 확인
          </button>
        </div>
      </dialog>
    </div>
  );
}
