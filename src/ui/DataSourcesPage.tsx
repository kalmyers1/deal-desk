/** Data Sources (SPEC section 15): every market figure in the game, with its source, date, status and approval. */
import { allRecords } from "../schema/figures";
import { Panel } from "./widgets";

export function DataSourcesPage() {
  const groups = allRecords();
  const all = groups.flatMap((g) => g.records);
  const unapproved = all.filter((r) => r.approval !== "approved").length;
  return (
    <>
      <div className="notice">
        <strong>
          {unapproved} of {all.length} figures are not yet approved.
        </strong>{" "}
        Every market number in the game is listed here. "Verified" means checked against the original source. "Reported" means taken from a named source that may not describe small buildings. "Assumed" means no source was found. Nothing may be treated as settled until it is approved.
      </div>
      {groups.map((group) => (
        <Panel key={group.group} title={group.group}>
          <div className="scroll">
            <table>
              <thead>
                <tr>
                  <th scope="col">Measure</th>
                  <th scope="col" className="num">Value</th>
                  <th scope="col" className="num">Range</th>
                  <th scope="col">Unit</th>
                  <th scope="col">As of</th>
                  <th scope="col">Source</th>
                  <th scope="col">Status</th>
                  <th scope="col">Approval</th>
                </tr>
              </thead>
              <tbody>
                {group.records.map((r) => (
                  <tr key={r.id} className={`status-${r.status}`}>
                    <th scope="row">
                      {r.measure}
                      <div className="detail">
                        {r.geography}. {r.definition} {r.notes}
                      </div>
                    </th>
                    <td className="num">{r.value.toLocaleString("en-US")}</td>
                    <td className="num">{r.low === null ? "" : `${r.low.toLocaleString("en-US")} to ${r.high!.toLocaleString("en-US")}`}</td>
                    <td>{r.unit}</td>
                    <td>
                      {r.asOf}
                      {r.retrievedOn ? <div className="detail">looked up {r.retrievedOn}</div> : null}
                    </td>
                    <td>
                      {r.sourceUrl ? (
                        <a href={r.sourceUrl} target="_blank" rel="noreferrer">
                          {r.sourceName}
                        </a>
                      ) : (
                        "No source"
                      )}
                    </td>
                    <td>
                      <span className={`tag tag-${r.status}`}>{r.status}</span>
                    </td>
                    <td>{r.approval === "approved" ? "Approved" : "Not yet approved"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Panel>
      ))}
    </>
  );
}
