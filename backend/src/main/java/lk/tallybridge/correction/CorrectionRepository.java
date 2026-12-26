package lk.tallybridge.correction;

import java.sql.ResultSet;
import java.sql.SQLException;
import java.sql.Types;
import java.time.Instant;
import java.time.OffsetDateTime;
import java.util.Currency;
import java.util.List;
import java.util.Optional;

import lk.tallybridge.correction.Correction.Status;
import lk.tallybridge.matching.ProblemType;
import lk.tallybridge.money.Money;

import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;

@Repository
class CorrectionRepository {

	private final JdbcClient jdbc;

	CorrectionRepository(JdbcClient jdbc) {
		this.jdbc = jdbc;
	}

	/** Returns nothing if the problem already has an open correction, or the correction an open reversal. */
	Optional<Long> insert(ProblemType type, String source, String reference, Money amount, String reason,
			String proposedBy, Long reversesId) {
		return jdbc.sql("""
				insert into correction
				    (problem_type, source, reference, amount_minor, currency, reason, proposed_by, reverses_id)
				values (:type, :source, :reference, :amount, :currency, :reason, :proposedBy, :reversesId)
				on conflict do nothing
				returning id""")
				.param("type", type.name())
				.param("source", source)
				.param("reference", reference)
				.param("amount", amount.minorUnits())
				.param("currency", amount.currency().getCurrencyCode())
				.param("reason", reason)
				.param("proposedBy", proposedBy)
				.param("reversesId", reversesId, Types.BIGINT)
				.query(Long.class)
				.optional();
	}

	Optional<Correction> find(long id) {
		return jdbc.sql("select * from correction where id = ?").param(id).query(CorrectionRepository::map).optional();
	}

	/** Makes anyone else who wants to decide the same correction wait until we are done. */
	Optional<Correction> findAndLock(long id) {
		return jdbc.sql("select * from correction where id = ? for update")
				.param(id)
				.query(CorrectionRepository::map)
				.optional();
	}

	List<Correction> findAll() {
		return jdbc.sql("select * from correction order by id").query(CorrectionRepository::map).list();
	}

	void decide(long id, Status status, String decidedBy, String note) {
		jdbc.sql("""
				update correction set status = :status, decided_by = :decidedBy, decided_at = now(), decision_note = :note
				where id = :id""")
				.param("status", status.name())
				.param("decidedBy", decidedBy)
				.param("note", note, Types.VARCHAR)
				.param("id", id)
				.update();
	}

	void markReversed(long id) {
		jdbc.sql("update correction set status = 'REVERSED' where id = ?").param(id).update();
	}

	private static Correction map(ResultSet row, int number) throws SQLException {
		return new Correction(row.getLong("id"), ProblemType.valueOf(row.getString("problem_type")),
				row.getString("source"), row.getString("reference"),
				new Money(row.getLong("amount_minor"), Currency.getInstance(row.getString("currency"))),
				row.getString("reason"), Status.valueOf(row.getString("status")), row.getString("proposed_by"),
				instant(row, "proposed_at"), row.getString("decided_by"), instant(row, "decided_at"),
				row.getString("decision_note"), row.getObject("reverses_id", Long.class), List.of());
	}

	private static Instant instant(ResultSet row, String column) throws SQLException {
		OffsetDateTime time = row.getObject(column, OffsetDateTime.class);
		return time == null ? null : time.toInstant();
	}

}
