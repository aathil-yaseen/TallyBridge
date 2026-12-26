package lk.tallybridge.matching;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.YearMonth;
import java.util.List;

import lk.tallybridge.database.TestDatabase;
import lk.tallybridge.ingestion.ImportService;
import lk.tallybridge.matching.MatchingReport.PaymentLine;
import lk.tallybridge.matching.MatchingReport.Status;
import lk.tallybridge.sampledata.SampleDataFiles;
import lk.tallybridge.sampledata.SampleDataGenerator;
import lk.tallybridge.sampledata.SampleDataSpec;
import lk.tallybridge.security.SignedInClient;

import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;

import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.context.SpringBootTest.WebEnvironment;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.context.annotation.Import;
import org.springframework.jdbc.core.simple.JdbcClient;

import static org.assertj.core.api.Assertions.assertThat;

/** Uploads the sample files and compares what the matcher finds with the answer key. */
@SpringBootTest(webEnvironment = WebEnvironment.RANDOM_PORT)
@Import(TestDatabase.class)
class MatchingApiTests {

	@TempDir
	Path folder;

	@LocalServerPort
	private int port;

	@Autowired
	private JdbcClient jdbc;

	@Autowired
	private ImportService importService;

	@Autowired
	private MatchingService matchingService;

	@BeforeEach
	@AfterEach
	void removeImports() {
		jdbc.sql("truncate raw_record, import_batch").update();
	}

	@ParameterizedTest
	@ValueSource(longs = { 1, 2, 3, 42, 2026 })
	void findsExactlyTheFaultsInTheAnswerKey(long seed) throws IOException {
		createSampleFiles(3, seed);
		uploadAll();

		MatchingReport report = matchingService.match();

		assertThat(problems(report)).containsExactlyInAnyOrderElementsOf(answerKey());
		assertThat(report.waiting()).isEmpty();
		assertThat(report.summary().matched() + report.summary().unmatched()).isEqualTo(300);
	}

	@Test
	void matchesEverythingWhenThereAreNoFaults() throws IOException {
		createSampleFiles(0, 7);
		uploadAll();

		assertThat(matchingService.match().summary()).isEqualTo(new MatchingReport.Summary(300, 300, 0, 0, 0));
	}

	@Test
	void doesNotCountOverlappingFilesTwice() throws IOException {
		createSampleFiles(3, 2026);
		uploadAll();
		MatchingReport before = matchingService.match();

		List<String> lines = Files.readAllLines(folder.resolve(SampleDataFiles.BANK_STATEMENT));
		upload("Demo Bank", "first-half.csv", String.join("\n", lines.subList(0, 30)));

		assertThat(matchingService.match()).isEqualTo(before);
	}

	@Test
	void ignoresFilesWithBadRows() throws IOException {
		createSampleFiles(0, 7);
		uploadAll();
		upload("Demo Bank", "bad.csv", """
				bank_ref,credit_date,description,amount,currency
				BNK-900001,2026-11-05,CASH DEPOSIT,100.00,LKR
				BNK-900002,2026-11-05,CASH DEPOSIT,oops,LKR
				""");

		assertThat(matchingService.match().problems()).isEmpty();
	}

	@Test
	void showsTheReportOverHttpWithAmountsAsText() throws IOException {
		createSampleFiles(3, 2026);
		uploadAll();
		MatchingReport report = matchingService.match();
		PaymentLine unmatched = report.payments().stream().filter(line -> line.status() == Status.UNMATCHED).findFirst().orElseThrow();

		SignedInClient.of(port, "asha")
				.get().uri("/api/matching").exchange()
				.expectStatus().isOk()
				.expectBody()
				.jsonPath("$.summary.orders").isEqualTo(300)
				.jsonPath("$.summary.problems").isEqualTo(21)
				.jsonPath("$.problems.length()").isEqualTo(21)
				.jsonPath("$.problems[0].amount").isEqualTo(report.problems().getFirst().amount().toString())
				.jsonPath("$.payments[?(@.orderRef == '" + unmatched.orderRef() + "')].status").isEqualTo("UNMATCHED");
	}

	private void createSampleFiles(int faultsPerType, long seed) throws IOException {
		SampleDataFiles.write(SampleDataGenerator.generate(
				new SampleDataSpec(YearMonth.of(2026, 11), 10, faultsPerType, seed)), folder);
	}

	private void uploadAll() throws IOException {
		upload("Demo Shop", SampleDataFiles.ORDERS);
		upload("DemoPay", SampleDataFiles.DEMOPAY_REPORT);
		upload("QuickPay", SampleDataFiles.QUICKPAY_REPORT);
		upload("Demo Bank", SampleDataFiles.BANK_STATEMENT);
	}

	private void upload(String source, String fileName) throws IOException {
		upload(source, fileName, Files.readString(folder.resolve(fileName)));
	}

	private void upload(String source, String fileName, String content) {
		importService.importFile(source, fileName, content.getBytes(StandardCharsets.UTF_8));
	}

	private List<String> answerKey() throws IOException {
		return Files.readAllLines(folder.resolve(SampleDataFiles.ANSWER_KEY)).stream().skip(1).toList();
	}

	private static List<String> problems(MatchingReport report) {
		return report.problems().stream()
				.map(problem -> String.join(",", problem.type().name(), problem.reference(),
						problem.amount().amount().toPlainString(), problem.amount().currency().getCurrencyCode()))
				.toList();
	}

}
