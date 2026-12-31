/**
 * A plain table: `columns` are names, `rows` are lists of cells. The first column is text and
 * the rest is lined up on the right, unless `text` lists other columns that are text too.
 * A row number in `strong` stands out.
 */
export default function Table({ label, columns, rows, text = [0], strong }) {
  const side = (column) => (text.includes(column) ? undefined : 'right');
  return (
    <div className="table-scroll" role="region" aria-label={label} tabIndex={0}>
      <table>
        <thead>
          <tr>
            {columns.map((name, i) => (
              <th key={name} scope="col" className={side(i)}>
                {name}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row, i) => (
            <tr key={i} className={i === strong ? 'bold' : undefined}>
              {row.map((cell, j) => (
                <td key={columns[j]} className={side(j)}>
                  {cell}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
