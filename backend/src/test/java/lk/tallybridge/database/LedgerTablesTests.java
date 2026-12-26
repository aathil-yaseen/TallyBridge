package lk.tallybridge.database;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;

import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.context.annotation.Import;
import org.springframework.dao.DataAccessException;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.transaction.annotation.Transactional;

import static org.assertj.core.api.Assertions.assertThatCode;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

/** Checks that PostgreSQL protects the ledger even if our Java code has a mistake. */
@SpringBootTest
@Import(TestDatabase.class)
@Transactional
class LedgerTablesTests {

	@Autowired
	private JdbcClient jdbc;

	private long correctionId;

	@BeforeEach
	void addCorrection() {
		correctionId = propose("ORD-1");
	}

	@Test
	void acceptsAJournalThatBalances() {
		long journalId = addJournal();
		addLine(journalId, "DEBIT", 7_500);
		addLine(journalId, "CREDIT", 7_500);

		assertThatCode(this::finishTransaction).doesNotThrowAnyException();
	}

	@Test
	void refusesAJournalThatDoesNotBalance() {
		long journalId = addJournal();
		addLine(journalId, "DEBIT", 7_500);
		addLine(journalId, "CREDIT", 7_400);

		assertThatThrownBy(this::finishTransaction).hasMessageContaining("does not balance");
	}

	@Test
	void refusesAJournalWithoutLines() {
		addJournal();

		assertThatThrownBy(this::finishTransaction).hasMessageContaining("does not balance");
	}

	@ParameterizedTest
	@ValueSource(strings = { "update journal_line set amount_minor = 1", "delete from journal_line",
			"truncate journal_line", "update journal set posted_at = now()", "delete from journal",
			"truncate journal, journal_line" })
	void neverChangesOrDeletesTheLedger(String change) {
		assertThatThrownBy(() -> jdbc.sql(change).update()).isInstanceOf(DataAccessException.class)
				.hasMessageContaining("The ledger cannot be changed");
	}

	@Test
	void nobodyCanDecideTheirOwnCorrection() {
		assertThatThrownBy(() -> jdbc.sql("""
				update correction set status = 'APPROVED', decided_by = 'asha', decided_at = now() where id = ?""")
				.param(correctionId).update()).hasMessageContaining("nobody_decides_their_own_correction");
	}

	@Test
	void anApprovedCorrectionMustNameTheApprover() {
		assertThatThrownBy(() -> jdbc.sql("update correction set status = 'APPROVED' where id = ?").param(correctionId)
				.update()).hasMessageContaining("decided_corrections_name_the_person");
	}

	@Test
	void oneProblemCannotHaveTwoOpenCorrections() {
		assertThatThrownBy(() -> propose("ORD-1")).isInstanceOf(DuplicateKeyException.class);
	}

	private long propose(String reference) {
		return jdbc.sql("""
				insert into correction (problem_type, source, reference, amount_minor, currency, reason, proposed_by)
				values ('FEE_DIFFERENCE', 'DemoPay', ?, 7500, 'LKR', 'Wrong fee', 'asha') returning id""")
				.param(reference).query(Long.class).single();
	}

	private long addJournal() {
		return jdbc.sql("insert into journal (correction_id) values (?) returning id").param(correctionId)
				.query(Long.class).single();
	}

	private void addLine(long journalId, String side, long amount) {
		jdbc.sql("insert into journal_line (journal_id, account, side, amount_minor, currency) values (?, 'BANK', ?, ?, 'LKR')")
				.params(journalId, side, amount).update();
	}

	/** Runs the checks that PostgreSQL normally does when a transaction ends. */
	private void finishTransaction() {
		jdbc.sql("set constraints all immediate").update();
	}

}
