package lk.tallybridge.ingestion;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;

/** Gives other parts of the application the uploaded records. */
@Repository
public class ImportedFiles {

	private final JdbcClient jdbc;

	ImportedFiles(JdbcClient jdbc) {
		this.jdbc = jdbc;
	}

	/** Every completed file, oldest first. Files with bad rows (FAILED) are never used. */
	public List<ImportedFile> findCompleted() {
		Map<Long, ImportedFile> files = new LinkedHashMap<>();
		jdbc.sql("""
				select b.id, s.name, s.file_format, r.content
				from raw_record r
				join import_batch b on b.id = r.import_batch_id
				join source_account s on s.id = b.source_account_id
				where b.status = 'COMPLETED'
				order by b.id, r.row_number""")
				.query(row -> {
					String source = row.getString("name");
					FileFormat format = FileFormat.valueOf(row.getString("file_format"));
					files.computeIfAbsent(row.getLong("id"), id -> new ImportedFile(id, source, new ArrayList<>()))
							.entries()
							.add(format.toEntry(source, CsvFileReader.cells(row.getString("content"))));
				});
		return List.copyOf(files.values());
	}

	public List<ProviderContract> findProviderContracts() {
		return jdbc.sql("""
				select name, agreed_fee_basis_points, payout_days
				from source_account where kind = 'PROVIDER' order by id""")
				.query(ProviderContract.class)
				.list();
	}

}
