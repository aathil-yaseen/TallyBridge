package lk.tallybridge.ingestion;

import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.util.HexFormat;
import java.util.List;
import java.util.Optional;

import lk.tallybridge.ingestion.CsvFileReader.Row;
import lk.tallybridge.ingestion.ImportResult.RowError;
import lk.tallybridge.ingestion.ImportResult.Status;

import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/** Saves an uploaded file once, however many times it is sent. */
@Service
public class ImportService {

	private static final int MAX_ERRORS_SHOWN = 20;

	private final JdbcClient jdbc;
	private final JdbcTemplate jdbcTemplate;

	ImportService(JdbcClient jdbc, JdbcTemplate jdbcTemplate) {
		this.jdbc = jdbc;
		this.jdbcTemplate = jdbcTemplate;
	}

	/** The file and all its rows are saved together. If anything fails, nothing is saved. */
	@Transactional
	public ImportResult importFile(String sourceName, String fileName, byte[] file) {
		Source source = findSource(sourceName);
		List<Row> rows = CsvFileReader.read(file, source.fileFormat(), source.currency());
		Status status = rows.stream().allMatch(row -> row.error() == null) ? Status.COMPLETED : Status.FAILED;
		String fingerprint = fingerprint(file);

		Optional<Long> newId = saveFile(source, fileName, fingerprint, status);
		if (newId.isPresent()) {
			saveRows(newId.get(), rows);
			return result(newId.get(), source, false);
		}
		return result(findFile(source, fingerprint), source, true);
	}

	/**
	 * Returns nothing if the file is already there. PostgreSQL decides this, not Java, so it is also safe when
	 * two people send the same file at the same moment.
	 */
	private Optional<Long> saveFile(Source source, String fileName, String fingerprint, Status status) {
		return jdbc.sql("""
				insert into import_batch (source_account_id, file_name, file_sha256, status)
				values (?, ?, ?, ?)
				on conflict (source_account_id, file_sha256) do nothing
				returning id""")
				.params(source.id(), fileName, fingerprint, status.name())
				.query(Long.class)
				.optional();
	}

	private void saveRows(long importId, List<Row> rows) {
		jdbcTemplate.batchUpdate("insert into raw_record (import_batch_id, row_number, content, error) values (?, ?, ?, ?)",
				rows.stream().map(row -> new Object[] { importId, row.number(), row.content(), row.error() }).toList());
	}

	private Source findSource(String name) {
		return jdbc.sql("select id, name, currency, file_format from source_account where name = ?")
				.param(name)
				.query(Source.class)
				.optional()
				.orElseThrow(() -> new InvalidUploadException("Unknown source. Use one of: " + String.join(", ", sourceNames())));
	}

	private List<String> sourceNames() {
		return jdbc.sql("select name from source_account order by id").query(String.class).list();
	}

	private long findFile(Source source, String fingerprint) {
		return jdbc.sql("select id from import_batch where source_account_id = ? and file_sha256 = ?")
				.params(source.id(), fingerprint)
				.query(Long.class)
				.single();
	}

	private ImportResult result(long importId, Source source, boolean alreadyImported) {
		List<RowError> errors = jdbc.sql("""
				select row_number as row, error from raw_record
				where import_batch_id = ? and error is not null
				order by row_number limit ?""")
				.params(importId, MAX_ERRORS_SHOWN)
				.query(RowError.class)
				.list();
		return jdbc.sql("""
				select b.file_name, b.status, count(*) as total_rows, count(r.error) as rows_with_errors
				from import_batch b join raw_record r on r.import_batch_id = b.id
				where b.id = ?
				group by b.id""")
				.param(importId)
				.query((row, number) -> new ImportResult(importId, source.name(), row.getString("file_name"),
						Status.valueOf(row.getString("status")), alreadyImported, row.getInt("total_rows"),
						row.getInt("rows_with_errors"), errors))
				.single();
	}

	/** The SHA-256 of the file. Changing even one letter gives a different fingerprint. */
	private static String fingerprint(byte[] file) {
		try {
			return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(file));
		}
		catch (NoSuchAlgorithmException ex) {
			throw new IllegalStateException("Every Java version must support SHA-256", ex);
		}
	}

	private record Source(long id, String name, String currency, FileFormat fileFormat) {
	}

}
