package lk.tallybridge.ledger;

import java.sql.ResultSet;
import java.sql.SQLException;
import java.time.Instant;
import java.time.OffsetDateTime;
import java.util.ArrayList;
import java.util.Currency;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;

import lk.tallybridge.ledger.JournalLine.Side;
import lk.tallybridge.ledger.LedgerView.Balance;
import lk.tallybridge.ledger.LedgerView.PostedJournal;
import lk.tallybridge.money.Money;

import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

/** Saves journals and reads them back. There is no method to change or delete one. */
@Repository
public class Ledger {

	private final JdbcClient jdbc;

	Ledger(JdbcClient jdbc) {
		this.jdbc = jdbc;
	}

	/** Must be called inside the transaction that approves the correction, so that both happen or neither does. */
	@Transactional(propagation = Propagation.MANDATORY)
	public void post(long correctionId, Journal journal) {
		long journalId = jdbc.sql("insert into journal (correction_id) values (?) returning id")
				.param(correctionId)
				.query(Long.class)
				.single();
		for (JournalLine line : journal.lines()) {
			jdbc.sql("insert into journal_line (journal_id, account, side, amount_minor, currency) values (?, ?, ?, ?, ?)")
					.params(journalId, line.account().name(), line.side().name(), line.amount().minorUnits(),
							line.amount().currency().getCurrencyCode())
					.update();
		}
	}

	public Optional<Journal> findByCorrection(long correctionId) {
		List<JournalLine> lines = jdbc.sql("""
				select l.account, l.side, l.amount_minor, l.currency
				from journal_line l join journal j on j.id = l.journal_id
				where j.correction_id = ? order by l.id""")
				.param(correctionId)
				.query((row, number) -> line(row))
				.list();
		return lines.isEmpty() ? Optional.empty() : Optional.of(new Journal(lines));
	}

	@Transactional(readOnly = true)
	public LedgerView view() {
		Map<Long, PostedJournal> journals = new LinkedHashMap<>();
		jdbc.sql("""
				select j.id, j.correction_id, j.posted_at, l.account, l.side, l.amount_minor, l.currency
				from journal j join journal_line l on l.journal_id = j.id
				order by j.id, l.id""")
				.query(row -> {
					long correctionId = row.getLong("correction_id");
					Instant postedAt = row.getObject("posted_at", OffsetDateTime.class).toInstant();
					journals.computeIfAbsent(row.getLong("id"),
							id -> new PostedJournal(id, correctionId, postedAt, new ArrayList<>()))
							.lines()
							.add(line(row));
				});
		return new LedgerView(balances(), List.copyOf(journals.values()));
	}

	private List<Balance> balances() {
		return jdbc.sql("""
				select account, currency,
				       coalesce(sum(amount_minor) filter (where side = 'DEBIT'), 0)::bigint as debits,
				       coalesce(sum(amount_minor) filter (where side = 'CREDIT'), 0)::bigint as credits
				from journal_line
				group by account, currency
				order by account, currency""")
				.query((row, number) -> new Balance(Account.valueOf(row.getString("account")), money(row, "debits"),
						money(row, "credits")))
				.list();
	}

	private static JournalLine line(ResultSet row) throws SQLException {
		return new JournalLine(Account.valueOf(row.getString("account")), Side.valueOf(row.getString("side")),
				money(row, "amount_minor"));
	}

	private static Money money(ResultSet row, String column) throws SQLException {
		return new Money(row.getLong(column), Currency.getInstance(row.getString("currency")));
	}

}
