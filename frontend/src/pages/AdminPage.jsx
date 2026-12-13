import { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft, Ban, Edit3, Plus, Shield, Trash2, Users } from 'lucide-react';
import apiClient from '../api/client';
import Header from '../components/Header';
import EnglishProfileFields from '../components/EnglishProfileFields';
import { useAuth } from '../context/AuthContext';

export default function AdminPage() {
  const { user: currentAdmin } = useAuth();

  const [users, setUsers] = useState([]);
  const [blockedEmails, setBlockedEmails] = useState([]);
  const [loading, setLoading] = useState(true);
  const [feedback, setFeedback] = useState({ type: '', message: '' });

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
  const [editError, setEditError] = useState('');

  // Delete user confirmation modal
  const deleteDialogRef = useRef(null);
  const [deletingUser, setDeletingUser] = useState(null);

  const loadData = useCallback(async () => {
    try {
      const [usersRes, blocksRes] = await Promise.all([
        apiClient.get('/api/admin/users'),
        apiClient.get('/api/admin/blocked-emails'),
      ]);
      setUsers(usersRes.data);
      setBlockedEmails(blocksRes.data);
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

  const openEditDialog = (targetUser) => {
    setEditingUser(targetUser);
    setEditName(targetUser.name);
    setEditNameEn(targetUser.name_en || '');
    setEditGender(targetUser.gender || '');
    setEditEmail(targetUser.email);
    setEditRole(targetUser.role);
    setEditPassword('');
    setEditError('');
    editDialogRef.current?.showModal();
  };

  const closeEditDialog = () => {
    editDialogRef.current?.close();
    setEditingUser(null);
  };

  const handleSaveUser = async (e) => {
    e.preventDefault();
    if (!editingUser) return;
    setEditError('');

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
            <Link
              to="/"
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm font-medium text-slate-700 hover:bg-slate-50"
            >
              <ArrowLeft className="w-4 h-4" aria-hidden="true" />
              <span>대시보드로</span>
            </Link>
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
            {/* 1. User Management */}
            <section
              aria-labelledby="admin-users-heading"
              className="rounded-2xl bg-white border border-slate-200 shadow-sm p-6"
            >
              <h2
                id="admin-users-heading"
                className="text-base font-bold text-slate-900 flex items-center gap-2 mb-4"
              >
                <Users className="w-5 h-5 text-indigo-600" aria-hidden="true" />
                <span>가입 사용자 관리 (정보 변경 / 삭제)</span>
              </h2>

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
              data-testid="admin-edit-save-btn"
              className="rounded-lg bg-indigo-600 text-white px-4 py-2 text-sm font-semibold hover:bg-indigo-700"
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
