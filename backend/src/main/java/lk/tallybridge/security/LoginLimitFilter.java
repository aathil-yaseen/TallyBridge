package lk.tallybridge.security;

import java.io.IOException;

import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;

import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpMethod;
import org.springframework.http.HttpStatus;
import org.springframework.web.filter.OncePerRequestFilter;

/** Answers 429 to an address that sent too many wrong passwords, without looking at the password. */
class LoginLimitFilter extends OncePerRequestFilter {

	private final LoginLimit limit;

	LoginLimitFilter(LoginLimit limit) {
		this.limit = limit;
	}

	@Override
	protected boolean shouldNotFilter(HttpServletRequest request) {
		return !HttpMethod.POST.matches(request.getMethod()) || !SecurityConfig.LOGIN.equals(request.getServletPath());
	}

	@Override
	protected void doFilterInternal(HttpServletRequest request, HttpServletResponse response, FilterChain chain)
			throws ServletException, IOException {
		if (limit.tryNow(request.getRemoteAddr())) {
			chain.doFilter(request, response);
			return;
		}
		response.setHeader(HttpHeaders.RETRY_AFTER, String.valueOf(LoginLimit.WINDOW.toSeconds()));
		response.setStatus(HttpStatus.TOO_MANY_REQUESTS.value());
	}

}
