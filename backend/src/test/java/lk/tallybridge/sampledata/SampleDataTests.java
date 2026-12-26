package lk.tallybridge.sampledata;

import java.io.IOException;
import java.math.BigDecimal;
import java.math.RoundingMode;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.LocalDate;
import java.time.YearMonth;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

class SampleDataTests {

	private static final YearMonth NOVEMBER = YearMonth.of(2026, 11);

	@TempDir
	Path folder;

	/**
	 * Reads only the three business files, finds every fault again, and compares with the answer key.
	 * It does not use the generator's own calculations, so a mistake in the generator cannot hide here.
	 */
	@ParameterizedTest
	@ValueSource(longs = { 1, 2, 3, 42, 2026 })
	void answerKeyListsExactlyTheFaultsInTheFiles(long seed) throws IOException {
		SampleDataFiles.write(SampleDataGenerator.generate(new SampleDataSpec(NOVEMBER, 10, 3, seed)), folder);

		List<String> expected = read(SampleDataFiles.ANSWER_KEY).stream()
				.map(row -> fault(row.get("fault_type"), row.get("reference"), row.get("amount")))
				.toList();

		assertThat(expected).hasSize(FaultType.values().length * 3);
		assertThat(findFaults()).containsExactlyInAnyOrderElementsOf(expected);
	}

	@Test
	void dataWithoutFaultsHasNoDifferences() throws IOException {
		SampleDataFiles.write(SampleDataGenerator.generate(new SampleDataSpec(NOVEMBER, 10, 0, 7)), folder);

		assertThat(read(SampleDataFiles.ORDERS)).hasSize(300);
		assertThat(findFaults()).isEmpty();
	}

	@Test
	void includesRefundsAsNormalBusiness() throws IOException {
		SampleDataFiles.write(SampleDataGenerator.generate(new SampleDataSpec(NOVEMBER, 10, 3, 2026)), folder);

		assertThat(readBothReports()).filteredOn(row -> row.get("type").equals("REFUND"))
				.isNotEmpty()
				.allSatisfy(row -> assertThat(row.get("gross")).startsWith("-"));
	}

	@Test
	void sameSeedGivesTheSameDataAndAnotherSeedDoesNot() {
		SampleDataSpec spec = new SampleDataSpec(NOVEMBER, 10, 3, 2026);

		assertThat(SampleDataGenerator.generate(spec)).isEqualTo(SampleDataGenerator.generate(spec));
		assertThat(SampleDataGenerator.generate(spec))
				.isNotEqualTo(SampleDataGenerator.generate(new SampleDataSpec(NOVEMBER, 10, 3, 2027)));
	}

	@Test
	void rejectsMoreFaultsThanTheDataCanHold() {
		assertThatThrownBy(() -> new SampleDataSpec(NOVEMBER, 10, 8, 1)).isInstanceOf(IllegalArgumentException.class);
		assertThatThrownBy(() -> new SampleDataSpec(NOVEMBER, 0, 0, 1)).isInstanceOf(IllegalArgumentException.class);
	}

	private List<String> findFaults() throws IOException {
		List<String> found = new ArrayList<>();
		Map<String, Map<String, String>> payments = new HashMap<>();
		Map<String, BigDecimal> payouts = new LinkedHashMap<>();
		Set<String> seenTransactions = new HashSet<>();

		for (Map<String, String> row : readBothReports()) {
			BigDecimal gross = new BigDecimal(row.get("gross"));
			BigDecimal fee = new BigDecimal(row.get("fee"));
			BigDecimal net = gross.subtract(fee);

			if (!seenTransactions.add(row.get("transaction_id"))) {
				found.add(fault("DUPLICATE_IN_REPORT", row.get("transaction_id"), row.get("gross")));
				continue;
			}
			payouts.merge(row.get("payout_ref"), net, BigDecimal::add);
			if (row.get("type").equals("PAYMENT")) {
				payments.put(row.get("order_ref"), row);
				BigDecimal agreedFee = gross.multiply(new BigDecimal("0.03")).setScale(2, RoundingMode.HALF_UP);
				if (fee.compareTo(agreedFee) != 0) {
					found.add(fault("FEE_DIFFERENCE", row.get("order_ref"), fee.subtract(agreedFee).toPlainString()));
				}
			}
		}

		for (Map<String, String> order : read(SampleDataFiles.ORDERS)) {
			Map<String, String> payment = payments.get(order.get("order_ref"));
			if (payment == null) {
				found.add(fault("MISSING_IN_REPORT", order.get("order_ref"), order.get("amount")));
				continue;
			}
			assertThat(payment.get("provider")).isEqualTo(order.get("provider"));
			BigDecimal shortBy = new BigDecimal(order.get("amount")).subtract(new BigDecimal(payment.get("gross")));
			if (shortBy.signum() != 0) {
				found.add(fault("WRONG_AMOUNT", order.get("order_ref"), shortBy.toPlainString()));
			}
		}

		for (Map<String, String> credit : read(SampleDataFiles.BANK_STATEMENT)) {
			String payoutRef = credit.get("description").replace("DEMOPAY ", "").replace("QUICKPAY ", "");
			BigDecimal payout = payouts.remove(payoutRef);
			if (payout == null) {
				found.add(fault("UNKNOWN_BANK_CREDIT", credit.get("bank_ref"), credit.get("amount")));
				continue;
			}
			assertThat(new BigDecimal(credit.get("amount"))).isEqualByComparingTo(payout);
			LocalDate normalDate = LocalDate.parse(payoutRef.substring("DP-".length())).plusDays(1);
			if (LocalDate.parse(credit.get("credit_date")).isAfter(normalDate)) {
				found.add(fault("LATE_PAYOUT", payoutRef, credit.get("amount")));
			}
		}
		payouts.forEach((ref, amount) -> found.add(fault("MISSING_BANK_CREDIT", ref, amount.toPlainString())));
		return found;
	}

	/** Gives the QuickPay rows the DemoPay column names, so both can be checked the same way. */
	private List<Map<String, String>> readBothReports() throws IOException {
		List<Map<String, String>> rows = new ArrayList<>();
		for (Map<String, String> row : read(SampleDataFiles.DEMOPAY_REPORT)) {
			assertThat(new BigDecimal(row.get("net")))
					.isEqualByComparingTo(new BigDecimal(row.get("gross")).subtract(new BigDecimal(row.get("fee"))));
			row.put("provider", "DEMOPAY");
			rows.add(row);
		}
		for (Map<String, String> row : read(SampleDataFiles.QUICKPAY_REPORT)) {
			assertThat(row.get("paid_on")).matches("\\d{2}/11/2026");
			rows.add(Map.of("provider", "QUICKPAY", "transaction_id", row.get("reference"), "type",
					row.get("kind").equals("SALE") ? "PAYMENT" : row.get("kind"), "order_ref", row.get("shop_order"),
					"gross", row.get("amount"), "fee", row.get("charge"), "payout_ref", row.get("settlement")));
		}
		return rows;
	}

	private static String fault(String type, String reference, String amount) {
		return type + " " + reference + " " + amount;
	}

	private List<Map<String, String>> read(String fileName) throws IOException {
		List<String> lines = Files.readAllLines(folder.resolve(fileName));
		String[] header = lines.getFirst().split(",");
		return lines.stream().skip(1).map(line -> {
			String[] cells = line.split(",", -1);
			assertThat(cells).hasSameSizeAs(header);
			Map<String, String> row = new HashMap<>();
			for (int i = 0; i < header.length; i++) {
				row.put(header[i], cells[i]);
			}
			return row;
		}).toList();
	}

}
