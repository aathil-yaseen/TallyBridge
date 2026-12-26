package lk.tallybridge.ingestion;

import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.YearMonth;
import java.util.ArrayList;
import java.util.List;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;

import lk.tallybridge.database.TestDatabase;
import lk.tallybridge.ingestion.ImportResult.RowError;
import lk.tallybridge.ingestion.ImportResult.Status;
import lk.tallybridge.sampledata.SampleDataFiles;
import lk.tallybridge.sampledata.SampleDataGenerator;
import lk.tallybridge.sampledata.SampleDataSpec;
import lk.tallybridge.security.SignedInClient;

import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.context.SpringBootTest.WebEnvironment;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.context.annotation.Import;
import org.springframework.core.io.ByteArrayResource;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.test.web.servlet.client.RestTestClient;
import org.springframework.util.LinkedMultiValueMap;
import org.springframework.util.MultiValueMap;

import static org.assertj.core.api.Assertions.assertThat;

/** Sends real files over HTTP to the running application. */
@SpringBootTest(webEnvironment = WebEnvironment.RANDOM_PORT)
@Import(TestDatabase.class)
class ImportApiTests {

	private static final String HEADER = "bank_ref,credit_date,description,amount,currency\n";
	private static final byte[] GOOD_FILE = bytes(HEADER + "BNK-1,2026-11-02,Sale,1500.00,LKR\n");

	@LocalServerPort
	private int port;

	@Autowired
	private JdbcClient jdbc;

	private RestTestClient client;

	@BeforeEach
	void connect() {
		client = SignedInClient.of(port, "asha");
	}

	@AfterEach
	void removeImports() {
		jdbc.sql("truncate raw_record, import_batch").update();
	}

	@Test
	void savesTheSameFileOnlyOnce() {
		ImportResult first = send("Demo Bank", "bank.csv", GOOD_FILE, 201);
		ImportResult second = send("Demo Bank", "bank.csv", GOOD_FILE, 200);
		ImportResult renamed = send("Demo Bank", "another-name.csv", GOOD_FILE, 200);

		assertThat(first.alreadyImported()).isFalse();
		assertThat(second.alreadyImported()).isTrue();
		assertThat(renamed.alreadyImported()).isTrue();
		assertThat(List.of(second.importId(), renamed.importId())).containsOnly(first.importId());
		assertThat(renamed.fileName()).isEqualTo("bank.csv");
		assertThat(count("import_batch")).isEqualTo(1);
		assertThat(count("raw_record")).isEqualTo(1);
	}

	@Test
	void savesOnlyOnceWhenTheFileIsSentManyTimesAtTheSameMoment() throws Exception {
		int senders = 8;
		CountDownLatch start = new CountDownLatch(1);
		List<Future<ImportResult>> answers = new ArrayList<>();
		try (ExecutorService threads = Executors.newFixedThreadPool(senders)) {
			for (int i = 0; i < senders; i++) {
				answers.add(threads.submit(() -> {
					start.await();
					return exchange("Demo Bank", "bank.csv", GOOD_FILE).expectStatus().is2xxSuccessful()
							.expectBody(ImportResult.class).returnResult().getResponseBody();
				}));
			}
			start.countDown();
		}

		List<ImportResult> results = new ArrayList<>();
		for (Future<ImportResult> answer : answers) {
			results.add(answer.get());
		}
		assertThat(results).filteredOn(result -> !result.alreadyImported()).hasSize(1);
		assertThat(results).extracting(ImportResult::importId).containsOnly(results.getFirst().importId());
		assertThat(count("import_batch")).isEqualTo(1);
		assertThat(count("raw_record")).isEqualTo(1);
	}

	@Test
	void importsAllSampleFilesWithoutErrors(@TempDir Path folder) throws Exception {
		SampleDataFiles.write(SampleDataGenerator.generate(new SampleDataSpec(YearMonth.of(2026, 11), 10, 3, 2026)), folder);

		int totalRows = 0;
		for (List<String> upload : List.of(
				List.of("Demo Shop", SampleDataFiles.ORDERS),
				List.of("DemoPay", SampleDataFiles.DEMOPAY_REPORT),
				List.of("QuickPay", SampleDataFiles.QUICKPAY_REPORT),
				List.of("Demo Bank", SampleDataFiles.BANK_STATEMENT))) {
			Path file = folder.resolve(upload.get(1));
			ImportResult result = send(upload.get(0), upload.get(1), Files.readAllBytes(file), 201);

			assertThat(result.status()).isEqualTo(Status.COMPLETED);
			assertThat(result.totalRows()).isEqualTo(Files.readAllLines(file).size() - 1);
			totalRows += result.totalRows();
		}
		assertThat(count("raw_record")).isEqualTo(totalRows);
	}

	@Test
	void marksTheWholeFileAsFailedWhenARowIsBadAndAcceptsTheCorrectedFile() {
		byte[] badFile = bytes(HEADER + "BNK-1,2026-11-02,Sale,1500.00,LKR\nBNK-2,2026-11-03,Sale,oops,LKR\n");
		byte[] corrected = bytes(HEADER + "BNK-1,2026-11-02,Sale,1500.00,LKR\nBNK-2,2026-11-03,Sale,20.00,LKR\n");

		ImportResult failed = send("Demo Bank", "bank.csv", badFile, 422);
		assertThat(failed.status()).isEqualTo(Status.FAILED);
		assertThat(failed.totalRows()).isEqualTo(2);
		assertThat(failed.rowsWithErrors()).isEqualTo(1);
		assertThat(failed.errors()).containsExactly(new RowError(3, "amount must be an amount like 1500.00"));

		assertThat(send("Demo Bank", "bank.csv", badFile, 422).alreadyImported()).isTrue();
		assertThat(send("Demo Bank", "bank.csv", corrected, 201).status()).isEqualTo(Status.COMPLETED);
	}

	@Test
	void savesNothingWhenTheUploadCannotBeUsed() {
		assertRefused("Demo Bank", "bank.csv", bytes("wrong,header\n1,2\n"), 400, "The first row must be");
		assertRefused("Nobody", "bank.csv", GOOD_FILE, 400, "Demo Shop, DemoPay, QuickPay, Demo Bank");
		assertRefused("DemoPay", "bank.csv", GOOD_FILE, 400, "The first row must be: transaction_id");
		assertRefused("Demo Bank", "big.csv", new byte[5 * 1024 * 1024 + 1], 413, "");

		assertThat(count("import_batch")).isZero();
	}

	@Test
	void saysWhatIsMissingWhenThereIsNoFile() {
		MultiValueMap<String, Object> form = new LinkedMultiValueMap<>();
		form.add("source", "Demo Bank");

		client.post().uri("/api/imports").contentType(MediaType.MULTIPART_FORM_DATA).body(form).exchange()
				.expectStatus().isBadRequest()
				.expectBody(String.class).value(body -> assertThat(body).contains("file"));
	}

	private ImportResult send(String source, String fileName, byte[] file, int expectedStatus) {
		return exchange(source, fileName, file).expectStatus().isEqualTo(expectedStatus)
				.expectBody(ImportResult.class).returnResult().getResponseBody();
	}

	private void assertRefused(String source, String fileName, byte[] file, int expectedStatus, String message) {
		exchange(source, fileName, file).expectStatus().isEqualTo(expectedStatus)
				.expectBody(String.class).value(body -> assertThat(body).contains(message));
	}

	private RestTestClient.ResponseSpec exchange(String source, String fileName, byte[] file) {
		MultiValueMap<String, Object> form = new LinkedMultiValueMap<>();
		form.add("source", source);
		form.add("file", new ByteArrayResource(file) {
			@Override
			public String getFilename() {
				return fileName;
			}
		});
		return client.post().uri("/api/imports").contentType(MediaType.MULTIPART_FORM_DATA).body(form).exchange();
	}

	private int count(String table) {
		return jdbc.sql("select count(*) from " + table).query(Integer.class).single();
	}

	private static byte[] bytes(String text) {
		return text.getBytes(StandardCharsets.UTF_8);
	}

}
