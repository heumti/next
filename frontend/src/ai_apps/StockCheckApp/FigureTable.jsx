// 공시 핵심 숫자 표 (설계서 §13). 문제 화면에는 비율·방향만, 답한 뒤에는 금액 칸이 더해집니다.
export default function FigureTable({ figures, withAmount, testId }) {
  if (!figures?.length) return null;
  return (
    <table className="mt-2 w-full text-left text-sm">
      <tbody className="text-slate-700">
        {figures.map((f) => (
          <tr key={f.name} data-testid={testId} className="border-t border-slate-200 align-top">
            <td className="whitespace-nowrap py-1 pr-3 font-medium">{f.name}</td>
            <td className="py-1 pr-3">
              {f.value}
              {f.basis && <span className="ml-1 text-xs text-slate-400">({f.basis})</span>}
            </td>
            {withAmount && <td className="py-1 text-xs text-slate-500">{f.amount}</td>}
          </tr>
        ))}
      </tbody>
    </table>
  );
}
