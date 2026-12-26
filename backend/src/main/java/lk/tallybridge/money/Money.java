package lk.tallybridge.money;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.util.Currency;
import java.util.Objects;

import com.fasterxml.jackson.annotation.JsonValue;

/**
 * An exact amount of money, stored as whole minor units (cents).
 * LKR 75.00 is stored as 7500. We never use double, because double cannot hold 0.10 exactly.
 */
public record Money(long minorUnits, Currency currency) {

	private static final BigDecimal BASIS_POINTS_IN_WHOLE = BigDecimal.valueOf(10_000);

	public Money {
		Objects.requireNonNull(currency, "currency");
	}

	/** Creates money from text such as "15000.00". Fails if there are too many decimal places. */
	public static Money of(String amount, String currencyCode) {
		Currency currency = Currency.getInstance(currencyCode);
		long minorUnits = new BigDecimal(amount)
				.movePointRight(currency.getDefaultFractionDigits())
				.longValueExact();
		return new Money(minorUnits, currency);
	}

	public Money plus(Money other) {
		requireSameCurrency(other);
		return new Money(Math.addExact(minorUnits, other.minorUnits), currency);
	}

	public Money minus(Money other) {
		requireSameCurrency(other);
		return new Money(Math.subtractExact(minorUnits, other.minorUnits), currency);
	}

	/** The same amount with the opposite sign. */
	public Money negated() {
		return new Money(Math.negateExact(minorUnits), currency);
	}

	/** Calculates a fee. 100 basis points = 1%, so 3% is 300. Half a cent rounds up. */
	public Money feeAt(int basisPoints) {
		long fee = BigDecimal.valueOf(minorUnits)
				.multiply(BigDecimal.valueOf(basisPoints))
				.divide(BASIS_POINTS_IN_WHOLE, 0, RoundingMode.HALF_UP)
				.longValueExact();
		return new Money(fee, currency);
	}

	public boolean isZero() {
		return minorUnits == 0;
	}

	public boolean isNegative() {
		return minorUnits < 0;
	}

	/** The amount without its currency, such as 75.00. */
	public BigDecimal amount() {
		return BigDecimal.valueOf(minorUnits, currency.getDefaultFractionDigits());
	}

	/** Also used in API answers, so that no program reads an amount as an inexact number. */
	@Override
	@JsonValue
	public String toString() {
		return currency.getCurrencyCode() + " " + amount().toPlainString();
	}

	private void requireSameCurrency(Money other) {
		if (!currency.equals(other.currency)) {
			throw new IllegalArgumentException("Cannot combine " + currency + " with " + other.currency);
		}
	}

}
