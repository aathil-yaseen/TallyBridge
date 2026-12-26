package lk.tallybridge.ingestion;

import java.nio.charset.StandardCharsets;
import java.util.List;

import lk.tallybridge.ingestion.CsvFileReader.Row;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

class CsvFileReaderTests {

	private static final String HEADER = "bank_ref,credit_date,description,amount,currency\n";
	private static final String GOOD_ROW = "BNK-1,2026-11-02,DEMOPAY DP-2026-11-01,1500.00,LKR";

	@Test
	void keepsEachRowExactlyAsItWasInTheFile() {
		String quoted = "BNK-2,2026-11-03,\"Cash, \"\"counter 3\"\"\",20.00,LKR";

		assertThat(read(HEADER + GOOD_ROW + "\r\n" + quoted + "\r\n"))
				.containsExactly(new Row(2, GOOD_ROW, null), new Row(3, quoted, null));
	}

	@Test
	void usesTheSameRowNumbersAsExcelWhenThereAreBlankLines() {
		assertThat(read(HEADER + GOOD_ROW + "\n\n" + GOOD_ROW + "\n\n")).extracting(Row::number).containsExactly(2, 4);
	}

	@Test
	void ignoresTheInvisibleMarkThatExcelAdds() {
		assertThat(read("\uFEFF" + HEADER + GOOD_ROW)).containsExactly(new Row(2, GOOD_ROW, null));
	}

	@ParameterizedTest
	@CsvSource(delimiter = '|', textBlock = """
			BNK-1,2026-11-31,Sale,1500.00,LKR  | credit_date must be a date like 2026-11-30
			BNK-1,02/11/2026,Sale,1500.00,LKR  | credit_date must be a date like 2026-11-30
			BNK-1,2026-11-02,Sale,abc,LKR      | amount must be an amount like 1500.00
			BNK-1,2026-11-02,Sale,1.5E+04,LKR  | amount must be an amount like 1500.00
			BNK-1,2026-11-02,Sale,10.005,LKR   | amount must be an amount like 1500.00
			BNK-1,+999999999-12-31,Sale,1500.00,LKR | credit_date must be a date like 2026-11-30
			BNK-1,2026-11-02,Sale,99999999999999999999,LKR | amount must be an amount like 1500.00
			BNK-1,2026-11-02,Sale,92233720368547758.07,LKR | amount must be an amount like 1500.00
			BNK-1,2026-11-02,Sale,1500.00,USD  | currency must be LKR
			,2026-11-02,Sale,,LKR              | bank_ref is empty; amount is empty
			BNK-1,2026-11-02,Sale,1500.00      | expected 5 columns but found 4
			""")
	void explainsWhatIsWrongWithABadRow(String row, String error) {
		assertThat(read(HEADER + row)).extracting(Row::error).containsExactly(error);
	}

	@Test
	void readsQuickPayDatesWithTheDayFirst() {
		String header = "reference,kind,paid_on,shop_order,amount,charge,currency,settlement\n";
		String good = "TXN-1,SALE,30/11/2026,ORD-1,100.00,3.00,LKR,QP-1\n";
		String bad = "TXN-2,PAYMENT,31/11/2026,ORD-2,100.00,3.00,LKR,QP-1\n";

		assertThat(CsvFileReader.read(bytes(header + good + bad), FileFormat.QUICKPAY_REPORT, "LKR"))
				.extracting(Row::error)
				.containsExactly(null, "kind must be SALE or REFUND; paid_on must be a date like 30/11/2026");
	}

	@Test
	void refusesFilesThatCannotBeUsedAtAll() {
		assertRefused(bytes(""), "The first row must be");
		assertRefused(bytes("a,b,c\n1,2,3"), "The first row must be: bank_ref,credit_date");
		assertRefused(bytes(HEADER), "no rows");
		assertRefused(bytes(HEADER + "\n\n"), "no rows");
		assertRefused(bytes(HEADER + "BNK-1,2026-11-02,\"no end,1500.00,LKR"), "not valid CSV");
		assertRefused(bytes(HEADER + "BNK-1,2026-11-02,\0,1500.00,LKR"), "not a text file");
		assertRefused(new byte[] { 'P', 'K', (byte) 0xFF, (byte) 0xFE }, "not a UTF-8 text file");
	}

	private static void assertRefused(byte[] file, String message) {
		assertThatThrownBy(() -> CsvFileReader.read(file, FileFormat.BANK_STATEMENT, "LKR"))
				.isInstanceOf(InvalidUploadException.class)
				.hasMessageContaining(message);
	}

	private static List<Row> read(String text) {
		return CsvFileReader.read(bytes(text), FileFormat.BANK_STATEMENT, "LKR");
	}

	private static byte[] bytes(String text) {
		return text.getBytes(StandardCharsets.UTF_8);
	}

}
