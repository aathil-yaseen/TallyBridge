package lk.tallybridge.security;

import java.time.Clock;

import jakarta.servlet.DispatcherType;

import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.http.HttpMethod;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.security.config.annotation.web.builders.HttpSecurity;
import org.springframework.security.config.annotation.web.configurers.CsrfConfigurer;
import org.springframework.security.config.annotation.web.configurers.RequestCacheConfigurer;
import org.springframework.security.core.userdetails.User;
import org.springframework.security.core.userdetails.UserDetailsService;
import org.springframework.security.core.userdetails.UsernameNotFoundException;
import org.springframework.security.crypto.factory.PasswordEncoderFactories;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.security.web.SecurityFilterChain;
import org.springframework.security.web.authentication.HttpStatusEntryPoint;
import org.springframework.security.web.authentication.UsernamePasswordAuthenticationFilter;
import org.springframework.security.web.authentication.logout.HttpStatusReturningLogoutSuccessHandler;

/** Nobody can use the application without signing in. After that, a session cookie says who they are. */
@Configuration
class SecurityConfig {

	static final String LOGIN = "/api/login";

	@Bean
	SecurityFilterChain securityFilterChain(HttpSecurity http) throws Exception {
		LoginLimit limit = new LoginLimit(Clock.systemUTC());
		return http
				.authorizeHttpRequests(requests -> requests
						// Lets error answers through. The page that caused the error was already checked.
						.dispatcherTypeMatchers(DispatcherType.ERROR).permitAll()
						.requestMatchers("/api/me").permitAll()
						// The empty screens hold no data. They must load before anyone can sign in.
						.requestMatchers(HttpMethod.GET, "/", "/index.html", "/favicon.svg", "/assets/**").permitAll()
						.anyRequest().authenticated())
				.formLogin(login -> login
						.loginProcessingUrl(LOGIN)
						.successHandler((request, response, user) -> {
							limit.forgetOne(request.getRemoteAddr());
							response.setStatus(HttpStatus.NO_CONTENT.value());
						})
						.failureHandler((request, response, error) -> response.setStatus(HttpStatus.UNAUTHORIZED.value())))
				.addFilterBefore(new LoginLimitFilter(limit), UsernamePasswordAuthenticationFilter.class)
				.logout(logout -> logout
						.logoutUrl("/api/logout")
						.logoutSuccessHandler(new HttpStatusReturningLogoutSuccessHandler(HttpStatus.NO_CONTENT)))
				.exceptionHandling(errors -> errors
						.authenticationEntryPoint(new HttpStatusEntryPoint(HttpStatus.UNAUTHORIZED)))
				// Another website cannot act for a signed-in person, because it cannot read our CSRF token.
				.csrf(CsrfConfigurer::spa)
				.requestCache(RequestCacheConfigurer::disable)
				.build();
	}

	@Bean
	PasswordEncoder passwordEncoder() {
		return PasswordEncoderFactories.createDelegatingPasswordEncoder();
	}

	@Bean
	UserDetailsService userDetailsService(JdbcClient jdbc) {
		return username -> jdbc.sql("select password_hash from app_user where username = ? and password_hash is not null")
				.param(username)
				.query(String.class)
				.optional()
				.map(hash -> User.withUsername(username).password(hash).build())
				.orElseThrow(() -> new UsernameNotFoundException("Unknown user"));
	}

}
