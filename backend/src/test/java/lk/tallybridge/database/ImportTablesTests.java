package lk.tallybridge.database;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.context.annotation.Import;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.transaction.annotation.Transactional;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

/** Checks the rules that PostgreSQL itself enforces. Each test is rolled back afterwards. */
@SpringBootTest
@Import(TestDatabase.class)
@Transactional
class ImportTablesTests {

	private static final String FINGERPRINT = "a".repeat(64);

	@Autowired
	private JdbcClient jdbc;

	private long bankId;

	@BeforeEach
	void addBank() {
		bankId = addSource("Test Bank", "BANK", "LKR");
	}

	@Test
	void rejectsTheSameFileTwiceForOneSource() {
		addFile(bankId, FINGERPRINT);

		assertThatThrownBy(() -> addFile(bankId, FINGERPRINT)).isInstanceOf(DuplicateKeyException.class);
	}

	@Test
	void allowsTheSameFingerprintForAnotherSource() {
		long providerId = addSource("Test Pay", "PROVIDER", "LKR");
		addFile(bankId, FINGERPRINT);
		addFile(providerId, FINGERPRINT);

		assertThat(jdbc.sql("select count(*) from import_batch").query(Long.class).single()).isEqualTo(2);
	}

	@Test
	void rejectsAnInvalidFingerprint() {
		assertThatThrownBy(() -> addFile(bankId, "not-a-fingerprint"))
				.isInstanceOf(DataIntegrityViolationException.class);
	}

	@Test
	void rejectsAnUnknownKindOfSource() {
		assertThatThrownBy(() -> addSource("Mystery", "SOMETHING", "LKR"))
				.isInstanceOf(DataIntegrityViolationException.class);
	}

	@Test
	void rejectsAnInvalidCurrency() {
		assertThatThrownBy(() -> addSource("Other Bank", "BANK", "rupees"))
				.isInstanceOf(DataIntegrityViolationException.class);
	}

	@Test
	void rejectsAProviderWithoutAContract() {
		assertThatThrownBy(() -> jdbc.sql("""
				insert into source_account (name, kind, currency, file_format)
				values ('No Contract Pay', 'PROVIDER', 'LKR', 'DEMOPAY_REPORT')""").update())
				.isInstanceOf(DataIntegrityViolationException.class);
	}

	@Test
	void rejectsTheSameRowNumberTwiceInOneFile() {
		long batchId = addFile(bankId, FINGERPRINT);
		addRow(batchId, 1);

		assertThatThrownBy(() -> addRow(batchId, 1)).isInstanceOf(DuplicateKeyException.class);
	}

	private long addSource(String name, String kind, String currency) {
		return jdbc.sql("""
				insert into source_account
				    (name, kind, currency, file_format, agreed_fee_basis_points, payout_days)
				values (?, ?, ?, 'BANK_STATEMENT', 300, 1) returning id""")
				.params(name, kind, currency)
				.query(Long.class)
				.single();
	}

	private long addFile(long sourceId, String fingerprint) {
		return jdbc.sql("""
				insert into import_batch (source_account_id, file_name, file_sha256)
				values (?, 'statement.csv', ?) returning id""")
				.params(sourceId, fingerprint)
				.query(Long.class)
				.single();
	}

	private void addRow(long batchId, int rowNumber) {
		jdbc.sql("insert into raw_record (import_batch_id, row_number, content) values (?, ?, 'a,b,c')")
				.params(batchId, rowNumber)
				.update();
	}

}
