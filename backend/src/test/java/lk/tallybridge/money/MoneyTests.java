package lk.tallybridge.money;

import org.junit.jupiter.api.Test;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

class MoneyTests {

	@Test
	void storesAmountsAsWholeCents() {
		assertThat(Money.of("75.00", "LKR").minorUnits()).isEqualTo(7_500);
		assertThat(Money.of("75", "LKR")).isEqualTo(Money.of("75.00", "LKR"));
	}

	@Test
	void addsSmallAmountsExactly() {
		// With double, 0.1 + 0.2 gives 0.30000000000000004.
		assertThat(Money.of("0.10", "LKR").plus(Money.of("0.20", "LKR"))).isEqualTo(Money.of("0.30", "LKR"));
	}

	@Test
	void roundsHalfACentUpWhenCalculatingAFee() {
		// 3% of 0.50 is 0.015, which rounds to 0.02.
		assertThat(Money.of("0.50", "LKR").feeAt(300)).isEqualTo(Money.of("0.02", "LKR"));
		// 3% of 0.48 is 0.0144, which rounds to 0.01.
		assertThat(Money.of("0.48", "LKR").feeAt(300)).isEqualTo(Money.of("0.01", "LKR"));
	}

	@Test
	void rejectsMoreDecimalPlacesThanTheCurrencyHas() {
		assertThatThrownBy(() -> Money.of("10.005", "LKR")).isInstanceOf(ArithmeticException.class);
	}

	@Test
	void refusesToMixCurrencies() {
		Money rupees = Money.of("100.00", "LKR");
		Money dollars = Money.of("100.00", "USD");

		assertThatThrownBy(() -> rupees.plus(dollars)).isInstanceOf(IllegalArgumentException.class);
		assertThatThrownBy(() -> rupees.minus(dollars)).isInstanceOf(IllegalArgumentException.class);
	}

	@Test
	void failsInsteadOfOverflowing() {
		Money largest = new Money(Long.MAX_VALUE, Money.of("0", "LKR").currency());

		assertThatThrownBy(() -> largest.plus(Money.of("0.01", "LKR"))).isInstanceOf(ArithmeticException.class);
	}

	@Test
	void printsCurrencyAndAmount() {
		assertThat(Money.of("12475", "LKR")).hasToString("LKR 12475.00");
	}

}
