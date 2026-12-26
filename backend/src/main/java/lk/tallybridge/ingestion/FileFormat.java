package lk.tallybridge.ingestion;

import java.time.LocalDate;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.function.Function;

import lk.tallybridge.ingestion.FileFormat.Column.Type;
import lk.tallybridge.ingestion.ImportedFile.BankCredit;
import lk.tallybridge.ingestion.ImportedFile.Entry;
import lk.tallybridge.ingestion.ImportedFile.ProviderTransaction;
import lk.tallybridge.ingestion.ImportedFile.ShopOrder;
import lk.tallybridge.money.Money;

/**
 * The columns we expect in each kind of file, and what they mean.
 * To support a new payment company, add its format here.
 */
enum FileFormat {

	SHOP_ORDERS(
			row -> new ShopOrder(row.text("order_ref"), row.isoDate("order_date"), row.text("provider"),
					row.money("amount")),
			new Column("order_ref", Type.TEXT),
			new Column("order_date", Type.ISO_DATE),
			new Column("provider", Type.TEXT),
			new Column("amount", Type.AMOUNT),
			new Column("currency", Type.CURRENCY)),

	DEMOPAY_REPORT(
			row -> new ProviderTransaction(row.text("transaction_id"), row.isoDate("transaction_date"), row.source(),
					row.text("type").equals("REFUND"), row.text("order_ref"), row.money("gross"), row.money("fee"),
					row.text("payout_ref")),
			new Column("transaction_id", Type.TEXT),
			new Column("type", Type.PAYMENT_OR_REFUND),
			new Column("order_ref", Type.TEXT),
			new Column("transaction_date", Type.ISO_DATE),
			new Column("gross", Type.AMOUNT),
			new Column("fee", Type.AMOUNT),
			new Column("net", Type.AMOUNT),
			new Column("currency", Type.CURRENCY),
			new Column("payout_ref", Type.TEXT)),

	QUICKPAY_REPORT(
			row -> new ProviderTransaction(row.text("reference"), row.dayFirstDate("paid_on"), row.source(),
					row.text("kind").equals("REFUND"), row.text("shop_order"), row.money("amount"), row.money("charge"),
					row.text("settlement")),
			new Column("reference", Type.TEXT),
			new Column("kind", Type.SALE_OR_REFUND),
			new Column("paid_on", Type.DAY_FIRST_DATE),
			new Column("shop_order", Type.TEXT),
			new Column("amount", Type.AMOUNT),
			new Column("charge", Type.AMOUNT),
			new Column("currency", Type.CURRENCY),
			new Column("settlement", Type.TEXT)),

	BANK_STATEMENT(
			row -> new BankCredit(row.text("bank_ref"), row.isoDate("credit_date"), row.text("description"),
					row.money("amount")),
			new Column("bank_ref", Type.TEXT),
			new Column("credit_date", Type.ISO_DATE),
			new Column("description", Type.TEXT),
			new Column("amount", Type.AMOUNT),
			new Column("currency", Type.CURRENCY));

	private final Function<NamedCells, Entry> converter;
	private final List<Column> columns;

	FileFormat(Function<NamedCells, Entry> converter, Column... columns) {
		this.converter = converter;
		this.columns = List.of(columns);
	}

	List<Column> columns() {
		return columns;
	}

	List<String> header() {
		return columns.stream().map(Column::name).toList();
	}

	/** Turns the cells of one good row into a record. */
	Entry toEntry(String source, List<String> cells) {
		Map<String, String> values = new HashMap<>();
		for (int i = 0; i < columns.size(); i++) {
			values.put(columns.get(i).name(), cells.get(i));
		}
		return converter.apply(new NamedCells(source, values));
	}

	record Column(String name, Type type) {

		enum Type {
			TEXT, ISO_DATE, DAY_FIRST_DATE, AMOUNT, CURRENCY, PAYMENT_OR_REFUND, SALE_OR_REFUND
		}

	}

	/** The cells of one row, found by column name. */
	private record NamedCells(String source, Map<String, String> values) {

		String text(String column) {
			return values.get(column).strip();
		}

		LocalDate isoDate(String column) {
			return LocalDate.parse(values.get(column));
		}

		LocalDate dayFirstDate(String column) {
			return LocalDate.parse(values.get(column), CsvFileReader.DAY_FIRST);
		}

		Money money(String column) {
			return Money.of(values.get(column), values.get("currency"));
		}

	}

}
